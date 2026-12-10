import { useEffect, useState } from 'preact/hooks';
import type { Board, ListState, Person, Subject } from '../types';
import { api, ApiError, deleteOnUnload, setActor } from './api';
import { personFor, rememberList, setPersonFor } from './local';
import { showToast } from './toast';
import { t } from './i18n';

type Status = 'loading' | 'ready' | 'notfound' | 'error';

interface Op {
  id: number;
  apply: (s: ListState) => ListState;
}

let opSeq = 1;
let tmpSeq = 1;

const now = () => Date.now();

function withSubjects(s: ListState, subjects: Subject[]): ListState {
  return { ...s, subjects };
}

/** Client copy of the server's parent/board rules, so optimistic results match what the server will do. */
export function applyPatch(s: ListState, id: string, patch: Partial<Subject>): ListState {
  const byId = new Map(s.subjects.map((x) => [x.id, x]));
  const subj = byId.get(id);
  if (!subj) return s;
  const changes = new Map<string, Partial<Subject>>();
  const set = (sid: string, p: Partial<Subject>) => changes.set(sid, { ...(changes.get(sid) || {}), ...p });
  const stamp = now();
  const base: Partial<Subject> = { ...patch };

  if ('parentId' in patch) {
    let pid = patch.parentId || null;
    if (pid) {
      const parent = byId.get(pid);
      if (!parent) pid = null;
      else if (parent.parentId) pid = parent.parentId;
      if (pid === id) pid = null;
    }
    base.parentId = pid;
    if (pid) {
      const parent = byId.get(pid)!;
      base.board = parent.board;
      // children of the moved subject follow it under the new parent
      for (const c of s.subjects) if (c.parentId === id) set(c.id, { parentId: pid, board: parent.board });
    } else if (patch.board && patch.board !== subj.board) {
      for (const c of s.subjects) if (c.parentId === id) set(c.id, { board: patch.board, updatedAt: stamp });
    }
  } else if (patch.board && patch.board !== subj.board) {
    if (subj.parentId) base.parentId = null;
    for (const c of s.subjects) if (c.parentId === id) set(c.id, { board: patch.board, updatedAt: stamp });
  }
  if (['title', 'description', 'conclusion', 'priority', 'board', 'parentId', 'discussed'].some((k) => k in patch)) base.updatedAt = stamp;
  set(id, base);
  return withSubjects(
    s,
    s.subjects.map((x) => (changes.has(x.id) ? { ...x, ...changes.get(x.id) } : x)),
  );
}

function removeSubject(s: ListState, id: string): ListState {
  return withSubjects(
    s,
    s.subjects.filter((x) => x.id !== id).map((x) => (x.parentId === id ? { ...x, parentId: null } : x)),
  );
}

// The build of the page the server had when this page loaded. When the server comes back with
// another one, the page reloads itself, but never while something is being written.
let build = '';
let reloading = false;
function reloadWhenIdle() {
  if (reloading) return;
  reloading = true;
  const go = () => {
    // Anything being written anywhere on the page, focused or not, holds the reload back.
    const busy =
      !!document.querySelector('.cm-editor, .q-composer--open, .q-card--editing, .q-conclusion--writing, .q-sheet, .q-dragging, .q-pop') ||
      Array.from(document.querySelectorAll('input, textarea')).some((n) => {
        const f = n as HTMLInputElement;
        return f.type !== 'file' && f.type !== 'hidden' && f.type !== 'checkbox' && (f.value !== '' || f === document.activeElement);
      });
    if (busy) return void setTimeout(go, 4000);
    location.reload();
  };
  setTimeout(go, 800);
}

export class ListStore {
  key: string;
  base: ListState | null = null;
  view: ListState | null = null;
  status: Status = 'loading';
  online = true;
  me: string | null;
  private ops: Op[] = [];
  private subs = new Set<() => void>();
  private es: EventSource | null = null;
  private retry = 0;
  private retryTimer: number | undefined;
  private closed = false;
  private tmpIds = new Map<string, Promise<string>>();
  private pendingDeletes = new Map<string, number>();
  version = 0;
  /** Subjects already on screen once; a card seen for the first time after load comes in animated. */
  seen = new Set<string>();
  readyAt = 0;

  constructor(key: string) {
    this.key = key;
    this.me = personFor(key);
    setActor(this.me);
    this.keepWho();
  }

  subscribe(f: () => void) {
    this.subs.add(f);
    return () => this.subs.delete(f);
  }

  private emit() {
    this.version++;
    this.view = this.base ? this.ops.reduce((s, op) => op.apply(s), this.base) : null;
    this.subs.forEach((f) => f());
  }

  private setBase(s: ListState) {
    if (this.base && s.list.rev < this.base.list.rev) return;
    this.base = s;
    if (this.status !== 'ready') {
      this.readyAt = Date.now();
      s.subjects.forEach((x) => this.seen.add(x.id));
    }
    this.status = 'ready';
    // the person kept for this list may have been removed
    if (this.me && !s.people.some((p) => p.id === this.me)) this.setMe(null);
    rememberList(this.key, s.list.name);
    this.emit();
  }

  async start() {
    this.closed = false;
    try {
      // The page comes with the list as it was when served: draw it at once; the live channel
      // then brings anything newer.
      let s: ListState | null = null;
      try {
        const el = document.getElementById('q-state');
        const boot = el ? (JSON.parse(el.textContent || 'null') as ListState | null) : null;
        el?.remove();
        if (boot && boot.list?.key === this.key) s = boot;
      } catch {
        /* fall back to asking */
      }
      this.setBase(s || (await api.getList(this.key)));
      this.connect();
    } catch (e) {
      this.status = e instanceof ApiError && e.status === 404 ? 'notfound' : 'error';
      this.emit();
    }
    document.addEventListener('visibilitychange', this.onVisible);
    window.addEventListener('pagehide', this.flushDeletes);
    window.addEventListener('online', this.onVisible);
  }

  stop() {
    this.closed = true;
    this.flushDeletes();
    this.es?.close();
    this.es = null;
    clearTimeout(this.retryTimer);
    document.removeEventListener('visibilitychange', this.onVisible);
    window.removeEventListener('pagehide', this.flushDeletes);
    window.removeEventListener('online', this.onVisible);
  }

  private onVisible = () => {
    if (document.visibilityState !== 'visible' || this.closed || this.status !== 'ready') return;
    if (!this.es || this.es.readyState === 2) {
      clearTimeout(this.retryTimer);
      this.connect();
    }
  };

  private connect() {
    if (this.closed || typeof EventSource === 'undefined') return;
    this.es?.close();
    const es = new EventSource(api.eventsUrl(this.key));
    this.es = es;
    es.addEventListener('version', (ev) => {
      const b = String((ev as MessageEvent).data || '');
      if (!build) build = b;
      else if (b && b !== build) reloadWhenIdle();
    });
    es.addEventListener('state', (ev) => {
      try {
        this.setBase(JSON.parse((ev as MessageEvent).data));
        this.retry = 0;
        if (!this.online) {
          this.online = true;
          this.emit();
        }
      } catch {
        /* malformed event */
      }
    });
    es.onerror = () => {
      if (this.es !== es) return;
      if (this.online) {
        this.online = false;
        this.emit();
      }
      if (es.readyState === 2) {
        const delay = Math.min(30000, 1000 * 2 ** this.retry++);
        clearTimeout(this.retryTimer);
        this.retryTimer = window.setTimeout(() => this.connect(), delay);
      }
    };
  }

  /** The page's own address carries who is reading, so the server can send the list with the page. */
  private keepWho() {
    const path = '/q/' + this.key;
    document.cookie = this.me
      ? `who_${this.key}=${this.me}; path=${path}; max-age=31536000; samesite=lax`
      : `who_${this.key}=; path=${path}; max-age=0; samesite=lax`;
  }

  setMe(id: string | null) {
    const was = this.me;
    this.me = id;
    setPersonFor(this.key, id);
    setActor(id);
    this.keepWho();
    this.emit();
    // the subjects come once the server knows who is reading
    if (id !== was && this.status === 'ready' && !this.closed) this.connect();
  }

  person(id: string | null | undefined): Person | undefined {
    return id ? this.view?.people.find((p) => p.id === id) : undefined;
  }

  subject(id: string): Subject | undefined {
    return this.view?.subjects.find((s) => s.id === id);
  }

  /** Apply now, send, then fold the result into the base state (or roll back on failure). */
  private mutate<R>(
    apply: (s: ListState) => ListState,
    run: () => Promise<R>,
    commit?: (s: ListState, r: R) => ListState,
  ): Promise<R | undefined> {
    const op: Op = { id: opSeq++, apply };
    this.ops.push(op);
    this.emit();
    return run().then(
      (r) => {
        if (this.base) this.base = commit ? commit(this.base, r) : apply(this.base);
        this.ops = this.ops.filter((o) => o !== op);
        this.emit();
        return r;
      },
      (err) => {
        this.ops = this.ops.filter((o) => o !== op);
        this.emit();
        showToast({ text: t('toast.saveFailed') });
        console.warn(err);
        return undefined;
      },
    );
  }

  /** True once for a card that should come in animated. */
  isNew(id: string): boolean {
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    return Date.now() - this.readyAt > 600;
  }

  private realId(id: string): Promise<string> {
    return this.tmpIds.get(id) || Promise.resolve(id);
  }

  addSubject(fields: {
    title: string;
    description?: string;
    board: Board;
    priority?: number;
    parentId?: string | null;
  }) {
    const tmp = 'tmp_' + tmpSeq++;
    const stamp = now();
    const draft: Subject = {
      id: tmp,
      title: fields.title,
      description: fields.description || '',
      board: fields.board,
      priority: fields.priority || 0,
      parentId: null,
      authorId: this.me,
      updatedBy: this.me,
      discussed: false,
      conclusion: '',
      mentions: [],
      lang: '',
      tr: null,
      createdAt: stamp,
      updatedAt: stamp,
    };
    const apply = (s: ListState) => {
      let next = withSubjects(s, [...s.subjects, draft]);
      if (fields.parentId) next = applyPatch(next, tmp, { parentId: fields.parentId });
      return next;
    };
    let resolveId!: (v: string) => void;
    this.tmpIds.set(tmp, new Promise((r) => (resolveId = r)));
    return this.mutate(
      apply,
      async () => {
        const parentId = fields.parentId ? await this.realId(fields.parentId) : undefined;
        const body: any = { title: fields.title, board: fields.board };
        if (fields.description) body.description = fields.description;
        if (fields.priority) body.priority = fields.priority;
        if (parentId) body.parentId = parentId;
        return api.addSubject(this.key, body);
      },
      (s, r) => {
        resolveId(r.subject.id);
        this.seen.add(r.subject.id);
        if (s.subjects.some((x) => x.id === r.subject.id)) return s;
        return withSubjects(s, [...s.subjects, r.subject]);
      },
    ).then((r) => {
      if (!r) resolveId(tmp);
      return r;
    });
  }

  patchSubject(id: string, patch: Partial<Subject>) {
    return this.mutate(
      (s) => applyPatch(s, id, { ...patch, updatedBy: this.me }),
      async () => {
        const real = await this.realId(id);
        const body: any = { ...patch };
        if (body.parentId) body.parentId = await this.realId(body.parentId);
        return api.updateSubject(this.key, real, body);
      },
      (s, r) => (r?.subject ? applyPatch(s, id, patch) : s),
    );
  }

  /** Hidden at once; really deleted when the undo window closes (or the page goes away). */
  deleteSubject(id: string, onUndo?: () => void) {
    const op: Op = { id: opSeq++, apply: (s) => removeSubject(s, id) };
    this.ops.push(op);
    this.emit();
    const finish = () => {
      if (!this.pendingDeletes.has(id)) return;
      this.pendingDeletes.delete(id);
      this.realId(id)
        .then((real) => api.deleteSubject(this.key, real))
        .then(
          () => {
            if (this.base) this.base = removeSubject(this.base, id);
            this.ops = this.ops.filter((o) => o !== op);
            this.emit();
          },
          (e) => {
            this.ops = this.ops.filter((o) => o !== op);
            this.emit();
            if (!(e instanceof ApiError && e.status === 404)) showToast({ text: t('toast.saveFailed') });
          },
        );
    };
    const toastId = showToast(
      {
        text: t('toast.deleted'),
        action: t('toast.undo'),
        onAction: () => {
          this.pendingDeletes.delete(id);
          this.seen.delete(id);
          this.ops = this.ops.filter((o) => o !== op);
          this.emit();
          onUndo?.();
        },
        onExpire: finish,
      },
      6000,
    );
    this.pendingDeletes.set(id, toastId);
  }

  private flushDeletes = () => {
    for (const id of this.pendingDeletes.keys()) {
      if (!id.startsWith('tmp_')) deleteOnUnload(this.key, id);
    }
    this.pendingDeletes.clear();
  };

  async addPerson(name: string, avatar: string | null, photo?: string | null) {
    const r = await api.addPerson(this.key, name, avatar, photo);
    if (this.base && !this.base.people.some((p) => p.id === r.person.id))
      this.base = { ...this.base, people: [...this.base.people, r.person] };
    this.emit();
    return r.person;
  }

  async updatePerson(id: string, patch: { name?: string; avatar?: string | null; photo?: string | null }) {
    const r = await api.updatePerson(this.key, id, patch);
    if (this.base) this.base = { ...this.base, people: this.base.people.map((p) => (p.id === id ? r.person : p)) };
    this.emit();
    return r.person;
  }

  renameList(name: string) {
    return this.mutate(
      (s) => ({ ...s, list: { ...s.list, name, nameTr: null } }),
      () => api.renameList(this.key, name),
      (s, r) => (r && r.list ? r : s),
    );
  }

  /** null or '' gives the board its default name back. */
  renameBoard(board: Board, name: string | null) {
    const n = name && name.trim() ? name.replace(/\s+/g, ' ').trim().slice(0, 40) : null;
    return this.mutate(
      (s) => {
        const boards = { ...(s.list.boards || { backlog: { name: null, nameTr: null, lang: '' }, next: { name: null, nameTr: null, lang: '' } }) };
        boards[board] = { name: n, nameTr: null, lang: '' };
        return { ...s, list: { ...s.list, boards } };
      },
      () => api.renameBoard(this.key, board, n),
      (s, r) => (r && r.list ? r : s),
    );
  }

  /** Mark a subject discussed (or not); marking offers an undo. `extra` goes in the same change (e.g. a board). */
  setDiscussed(id: string, on: boolean, onUndo?: () => void, extra: Partial<Subject> = {}) {
    this.patchSubject(id, { discussed: on, ...extra });
    if (!on) return;
    showToast(
      {
        text: t('toast.discussed'),
        action: t('toast.undo'),
        onAction: () => {
          this.patchSubject(id, { discussed: false });
          onUndo?.();
        },
      },
      6000,
    );
  }

  async upload(blob: Blob): Promise<string> {
    const r = await api.upload(this.key, blob);
    return r.url;
  }
}

/** Re-render whenever the store changes. */
export function useStore(store: ListStore | null): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!store) return;
    const off = store.subscribe(() => setV(store.version));
    return () => {
      off();
    };
  }, [store]);
  return v;
}
