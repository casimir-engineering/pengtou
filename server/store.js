// Lists: one JSON file each, kept in memory once read. Mutations are
// synchronous on the in-memory list; saves are atomic (temp file + rename) and
// run one at a time per list, always writing the latest state.

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { writeFile, rename, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  KEY_RE, PERSON_ID_RE, SUBJECT_ID_RE, FILE_NAME_RE, newKey, newId, bad, notFound, HttpError, detectLang, sniffImage,
} from './util.js';
import { otherLang, translateTexts, translateFromCache, TrCache } from './translate.js';

const COLORS = ['#7a5cff', '#e5484d', '#12a594', '#f76b15', '#3e63dd', '#d6409f', '#46a758', '#ab4aba',
  '#0090ff', '#e54666', '#978365', '#ffb224'];
const MAX_SUBJECTS = 2000;
const MAX_PEOPLE = 200;
const TRANSLATE_DELAY = 1500;

export class Store {
  constructor(dataDir, translator) {
    this.dir = dataDir;
    this.listDir = join(dataDir, 'lists');
    this.filesDir = join(dataDir, 'files');
    mkdirSync(this.listDir, { recursive: true });
    mkdirSync(this.filesDir, { recursive: true });
    this.lists = new Map();      // key → state
    this.saving = new Map();     // key → { running, again, waiters }
    this.listeners = new Map();  // key → Set(fn)
    this.notifyQueued = new Set();
    this.translator = translator;
    this.cache = new TrCache(dataDir);
    this.pending = new Map();    // "key/target" → timer
    this.inFlight = 0;
    this.queue = [];
  }

  // ---- loading and saving ----

  path(key) { return join(this.listDir, `${key}.json`); }

  get(key) {
    if (!KEY_RE.test(key)) throw notFound();
    let l = this.lists.get(key);
    if (l) return l;
    if (!existsSync(this.path(key))) throw notFound();
    l = JSON.parse(readFileSync(this.path(key), 'utf8'));
    this.lists.set(key, l);
    normalize(l);
    this.backfill(l);
    return l;
  }

  exists(key) {
    try { this.get(key); return true; } catch { return false; }
  }

  save(l) {
    const key = l.list.key;
    let s = this.saving.get(key);
    if (!s) { s = { running: false, again: false, waiters: [] }; this.saving.set(key, s); }
    const p = new Promise((resolve, reject) => s.waiters.push({ resolve, reject }));
    if (s.running) s.again = true;
    else this.runSave(key, s);
    return p;
  }

  async runSave(key, s) {
    s.running = true;
    do {
      s.again = false;
      const waiters = s.waiters.splice(0);
      const l = this.lists.get(key);
      const file = this.path(key);
      const tmp = `${file}.${process.pid}.tmp`;
      try {
        await writeFile(tmp, JSON.stringify(l));
        await rename(tmp, file);
        waiters.forEach((w) => w.resolve());
      } catch (e) {
        console.log(`save ${key}: ${e.message}`);
        waiters.forEach((w) => w.reject(new HttpError(500, 'save_failed', 'Could not save the change.')));
      }
    } while (s.again || s.waiters.length);
    s.running = false;
  }

  /** After a change: bump rev, save, tell listeners. */
  async commit(l, { touch = true } = {}) {
    l.list.rev += 1;
    if (touch) l.list.updatedAt = Date.now();
    this.notify(l.list.key);
    await this.save(l);
  }

  // ---- live updates ----

  subscribe(key, fn) {
    let set = this.listeners.get(key);
    if (!set) { set = new Set(); this.listeners.set(key, set); }
    set.add(fn);
    return () => { set.delete(fn); if (!set.size) this.listeners.delete(key); };
  }

  listenerCount() {
    let n = 0;
    for (const s of this.listeners.values()) n += s.size;
    return n;
  }

  notify(key) {
    if (this.notifyQueued.has(key)) return;
    this.notifyQueued.add(key);
    setImmediate(() => {
      this.notifyQueued.delete(key);
      const set = this.listeners.get(key);
      const l = this.lists.get(key);
      if (!set || !l) return;
      const data = JSON.stringify(l);
      for (const fn of set) fn(data);
    });
  }

  // ---- lists ----

  async createList(name) {
    name = checkName(name, 80, 'name', 'The list name');
    let key;
    do key = newKey(); while (existsSync(this.path(key)));
    const now = Date.now();
    const l = {
      list: { key, name, nameTr: null, lang: detectLang(name), boards: defaultBoards(), createdAt: now, updatedAt: now, rev: 1 },
      people: [],
      subjects: [],
    };
    this.lists.set(key, l);
    await this.save(l);
    this.scheduleName(l);
    return l;
  }

  /** Rename the list and/or its boards. A board name of null or "" goes back to the default. */
  async patchList(key, body) {
    const l = this.get(key);
    if (body.name === undefined && body.boards === undefined) throw bad('bad_name', 'Send "name" and/or "boards".');
    const name = body.name === undefined ? undefined : checkName(body.name, 80, 'name', 'The list name');
    const boards = {};
    if (body.boards !== undefined) {
      if (!body.boards || typeof body.boards !== 'object' || Array.isArray(body.boards)) throw bad('bad_boards', 'boards must be an object: {"backlog": {"name": …}, "next": {"name": …}}.');
      for (const [id, v] of Object.entries(body.boards)) {
        checkBoard(id);
        if (!v || typeof v !== 'object' || v.name === undefined) throw bad('bad_boards', `boards.${id} must be {"name": "…"} (null or "" for the default name).`);
        const n = v.name === null || (typeof v.name === 'string' && !v.name.trim()) ? null : checkName(v.name, 40, 'board_name', 'A board name');
        boards[id] = n;
      }
    }
    let changed = false;
    if (name !== undefined && name !== l.list.name) {
      l.list.name = name;
      l.list.lang = detectLang(name);
      l.list.nameTr = null;
      this.textChangedName(l);
      changed = true;
    }
    for (const [id, n] of Object.entries(boards)) {
      const b = l.list.boards[id];
      if (b.name === n) continue;
      l.list.boards[id] = { name: n, nameTr: null, lang: n ? detectLang(n) : '' };
      this.textChangedBoard(l, id);
      changed = true;
    }
    if (changed) await this.commit(l);
    return l;
  }

  // ---- people ----

  findPerson(l, id) { return l.people.find((p) => p.id === id); }

  actor(l, id, required) {
    if (id === undefined || id === null || id === '') {
      if (required) throw bad('person_required', 'Say who is adding this: send the X-Person header (or "by" in the body) with your person id. Create yourself with POST …/people if you are not in the list yet.');
      return null;
    }
    if (typeof id !== 'string' || !this.findPerson(l, id)) throw bad('unknown_person', `No person with id "${String(id).slice(0, 40)}" in this list.`);
    return id;
  }

  checkAvatar(l, avatar) {
    if (avatar === null || avatar === undefined || avatar === '') return null;
    if (typeof avatar !== 'string') throw bad('bad_avatar', 'avatar must be a picture address from POST …/files, or null.');
    const m = avatar.match(/\/api\/q\/([a-z2-7]{20})\/files\/([^/?#]+)$/);
    if (!m || m[1] !== l.list.key || !FILE_NAME_RE.test(m[2]) || !existsSync(join(this.filesDir, m[1], m[2]))) {
      throw bad('bad_avatar', 'avatar must be a picture uploaded to this list with POST …/files, or null.');
    }
    return `/api/q/${m[1]}/files/${m[2]}`;
  }

  async addPerson(key, body) {
    const l = this.get(key);
    const name = checkName(body.name, 40, 'name', 'A person\'s name');
    const same = l.people.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (same) return { person: same, created: false };
    if (l.people.length >= MAX_PEOPLE) throw bad('too_many', `A list holds at most ${MAX_PEOPLE} people.`);
    const avatar = this.checkAvatar(l, body.avatar);
    let id;
    do id = newId('p'); while (this.findPerson(l, id));
    const used = new Map(COLORS.map((c) => [c, 0]));
    for (const p of l.people) used.set(p.color, (used.get(p.color) || 0) + 1);
    const color = [...used].sort((a, b) => a[1] - b[1])[0][0];
    const person = { id, name, avatar, color, createdAt: Date.now() };
    // the whole picture the round one was cut from, kept so it can be framed again
    const photo = avatar ? this.checkAvatar(l, body.photo) : null;
    if (photo) person.photo = photo;
    l.people.push(person);
    this.recomputeMentions(l);
    await this.commit(l);
    return { person, created: true };
  }

  async updatePerson(key, id, body) {
    const l = this.get(key);
    const p = PERSON_ID_RE.test(id) && this.findPerson(l, id);
    if (!p) throw new HttpError(404, 'not_found', 'No such person in this list.');
    let changed = false;
    if (body.name !== undefined) {
      const name = checkName(body.name, 40, 'name', 'A person\'s name');
      if (l.people.some((o) => o !== p && o.name.toLowerCase() === name.toLowerCase())) {
        throw new HttpError(409, 'name_taken', `Someone in this list is already called "${name}".`);
      }
      if (name !== p.name) { p.name = name; changed = true; this.recomputeMentions(l); }
    }
    if (body.avatar !== undefined) {
      const avatar = this.checkAvatar(l, body.avatar);
      if (avatar !== p.avatar) {
        p.avatar = avatar;
        changed = true;
        // a new picture no longer comes from the old whole one
        if (body.photo === undefined && p.photo) delete p.photo;
      }
    }
    if (body.photo !== undefined) {
      const photo = p.avatar ? this.checkAvatar(l, body.photo) : null;
      if (photo !== (p.photo || null)) {
        if (photo) p.photo = photo; else delete p.photo;
        changed = true;
      }
    }
    if (changed) await this.commit(l);
    return p;
  }

  recomputeMentions(l) {
    for (const s of l.subjects) s.mentions = mentionsIn(l.people, textOf(s));
  }

  // ---- subjects ----

  findSubject(l, id) { return l.subjects.find((s) => s.id === id); }

  subjectOr404(l, id) {
    const s = SUBJECT_ID_RE.test(id) && this.findSubject(l, id);
    if (!s) throw new HttpError(404, 'not_found', 'No such subject in this list.');
    return s;
  }

  findByTitle(l, title, exclude) {
    if (typeof title !== 'string' || !title.trim()) throw bad('bad_parent', 'parentTitle must be a subject\'s title.');
    const t = title.trim();
    const pool = l.subjects.filter((s) => s.id !== exclude);
    const exact = pool.filter((s) => s.title === t);
    if (exact.length === 1) return exact[0];
    const lower = t.toLowerCase();
    const sub = pool.filter((s) => s.title.toLowerCase().includes(lower) || (s.tr?.title || '').toLowerCase().includes(lower));
    if (exact.length === 0 && sub.length === 1) return sub[0];
    if (exact.length > 1 || sub.length > 1) throw bad('ambiguous_parent', `Several subjects match "${t}": use parentId instead.`);
    throw bad('bad_parent', `No subject matches "${t}".`);
  }

  /** The top-level subject `target` resolves to as a parent. */
  rootOf(l, target) {
    return target.parentId ? this.findSubject(l, target.parentId) || target : target;
  }

  async addSubject(key, body, by) {
    const l = this.get(key);
    const author = this.actor(l, by ?? body.by, true);
    if (l.subjects.length >= MAX_SUBJECTS) throw bad('too_many', `A list holds at most ${MAX_SUBJECTS} subjects.`);
    const title = checkTitle(body.title);
    const description = checkDescription(body.description ?? '');
    const conclusion = checkConclusion(body.conclusion ?? '');
    let board = body.board === undefined ? 'backlog' : checkBoard(body.board);
    const priority = body.priority === undefined ? 0 : checkPriority(body.priority);
    let parent = null;
    if (body.parentId !== undefined && body.parentId !== null) {
      parent = typeof body.parentId === 'string' && this.findSubject(l, body.parentId);
      if (!parent) throw bad('bad_parent', 'parentId is not a subject of this list.');
    } else if (body.parentTitle !== undefined && body.parentTitle !== null && body.parentTitle !== '') {
      parent = this.findByTitle(l, body.parentTitle);
    }
    if (parent) { parent = this.rootOf(l, parent); board = parent.board; }
    let id;
    do id = newId('s'); while (this.findSubject(l, id));
    const now = Date.now();
    const s = {
      id, title, description, conclusion, board, priority, parentId: parent ? parent.id : null,
      authorId: author, updatedBy: author, discussed: false,
      mentions: mentionsIn(l.people, `${title}\n${description}\n${conclusion}`),
      lang: '', tr: null, createdAt: now, updatedAt: now,
    };
    l.subjects.push(s);
    this.textChanged(l, s);
    await this.commit(l);
    return s;
  }

  async updateSubject(key, id, body, by) {
    const l = this.get(key);
    const s = this.subjectOr404(l, id);
    const actor = this.actor(l, by ?? body.by, false);
    const now = Date.now();
    let changed = false;
    let textChanged = false;
    const touch = (x) => { x.updatedAt = now; if (actor) x.updatedBy = actor; changed = true; };

    if (body.title !== undefined) {
      const title = checkTitle(body.title);
      if (title !== s.title) { s.title = title; textChanged = true; }
    }
    if (body.description !== undefined) {
      const d = checkDescription(body.description ?? '');
      if (d !== s.description) { s.description = d; textChanged = true; }
    }
    if (body.conclusion !== undefined) {
      const c = checkConclusion(body.conclusion ?? '');
      if (c !== s.conclusion) { s.conclusion = c; textChanged = true; }
    }
    if (textChanged) {
      touch(s);
      s.mentions = mentionsIn(l.people, textOf(s));
      this.textChanged(l, s);
    }
    if (body.priority !== undefined) {
      const p = checkPriority(body.priority);
      if (p !== s.priority) { s.priority = p; touch(s); }
    }
    if (body.discussed !== undefined) {
      if (typeof body.discussed !== 'boolean') throw bad('bad_discussed', 'discussed must be true or false.');
      if (body.discussed !== s.discussed) { s.discussed = body.discussed; touch(s); }
    }

    const board = body.board === undefined ? undefined : checkBoard(body.board);
    if (body.parentId !== undefined && body.parentId !== null) {
      // attach under a parent (one level deep)
      const target = typeof body.parentId === 'string' && this.findSubject(l, body.parentId);
      if (!target) throw bad('bad_parent', 'parentId is not a subject of this list.');
      const root = this.rootOf(l, target);
      if (root.id === s.id) throw bad('bad_parent', 'A subject cannot go under itself or under one of its own sub-subjects.');
      if (s.parentId !== root.id || s.board !== root.board) {
        s.parentId = root.id;
        s.board = root.board;
        touch(s);
      }
      for (const c of l.subjects) {
        if (c.parentId === s.id) { c.parentId = root.id; c.board = root.board; touch(c); }
      }
    } else if (body.parentId === null) {
      if (s.parentId) { s.parentId = null; touch(s); }
      if (board) this.moveBoard(l, s, board, touch);
    } else if (board) {
      if (s.parentId && board !== s.board) { s.parentId = null; touch(s); }
      this.moveBoard(l, s, board, touch);
    }

    if (changed) await this.commit(l);
    return s;
  }

  moveBoard(l, s, board, touch) {
    if (s.board !== board) { s.board = board; touch(s); }
    if (!s.parentId) {
      for (const c of l.subjects) if (c.parentId === s.id && c.board !== board) { c.board = board; touch(c); }
    }
  }

  async deleteSubject(key, id) {
    const l = this.get(key);
    const s = this.subjectOr404(l, id);
    l.subjects = l.subjects.filter((x) => x !== s);
    for (const c of l.subjects) if (c.parentId === s.id) c.parentId = null;
    const t = this.pending.get(`${key}/${s.id}`);
    if (t) { clearTimeout(t); this.pending.delete(`${key}/${s.id}`); }
    await this.commit(l);
  }

  // ---- files ----

  /** Store an uploaded picture as is; returns its address. */
  async saveFile(key, buf) {
    this.get(key);
    if (!buf.length) throw bad('empty', 'The picture is empty.');
    const img = sniffImage(buf);
    if (!img) throw new HttpError(415, 'not_an_image', 'Send a PNG, JPEG, WebP or GIF picture.');
    const dir = join(this.filesDir, key);
    await mkdir(dir, { recursive: true });
    const name = `${newId('f', 16)}.${img.ext}`;
    const tmp = join(dir, `.${name}.tmp`);
    await writeFile(tmp, buf);
    await rename(tmp, join(dir, name));
    return `/api/q/${key}/files/${name}`;
  }

  // ---- translation ----

  names(l) { return l.people.map((p) => p.name); }

  /** Called after a subject's title, description or conclusion changed. */
  textChanged(l, s) {
    s.lang = detectLang(textOf(s));
    s.tr = null;
    if (!this.translator.translate || !s.lang) return;
    const from = s.lang;
    const hit = translateFromCache([s.title, s.description, s.conclusion], from, otherLang(from), this.names(l), this.cache);
    if (hit) { s.tr = { title: hit[0], description: hit[1], conclusion: hit[2] }; return; }
    this.schedule(l.list.key, s.id);
  }

  textChangedName(l) {
    if (!this.translator.translate || !l.list.lang) return;
    const hit = translateFromCache([l.list.name], l.list.lang, otherLang(l.list.lang), [], this.cache);
    if (hit) { l.list.nameTr = hit[0]; return; }
    this.schedule(l.list.key, '');
  }

  textChangedBoard(l, id) {
    const b = l.list.boards[id];
    if (!this.translator.translate || !b.name || !b.lang) return;
    const hit = translateFromCache([b.name], b.lang, otherLang(b.lang), [], this.cache);
    if (hit) { b.nameTr = hit[0]; return; }
    this.schedule(l.list.key, `board:${id}`);
  }

  scheduleName(l) { this.textChangedName(l); if (l.list.nameTr) this.commit(l, { touch: false }).catch(() => {}); }

  schedule(key, target) {
    const k = `${key}/${target}`;
    clearTimeout(this.pending.get(k));
    this.pending.set(k, setTimeout(() => {
      this.pending.delete(k);
      this.enqueue(() => this.translateTarget(key, target));
    }, TRANSLATE_DELAY));
  }

  /** A failed translation is tried again: soon at first, then further apart. */
  retry(key, target, attempt) {
    if (attempt >= 6) return;
    const k = `${key}/${target}`;
    if (this.pending.has(k)) return;
    this.pending.set(k, setTimeout(() => {
      this.pending.delete(k);
      this.enqueue(() => this.translateTarget(key, target, attempt + 1));
    }, [5000, 15000, 60000, 300000, 900000, 3600000][attempt]));
  }

  enqueue(job) {
    this.queue.push(job);
    this.pump();
  }

  pump() {
    while (this.inFlight < 2 && this.queue.length) {
      const job = this.queue.shift();
      this.inFlight++;
      job().catch((e) => { if (!e.paused) console.log(`translate: ${e.message}`); })
        .finally(() => { this.inFlight--; this.pump(); });
    }
  }

  /** target: subject id, '' for the list name, or board:<id> for a board's name. */
  async translateTarget(key, target, attempt = 0) {
    try {
      await this.translateOnce(key, target);
    } catch (e) {
      if (!e.paused) console.log(`translate: ${e.message}`);
      this.retry(key, target, attempt);
    }
  }

  async translateOnce(key, target) {
    const l = this.lists.get(key);
    if (!l || !this.translator.translate) return;
    if (target === '') {
      const name = l.list.name;
      const from = l.list.lang;
      if (!from || l.list.nameTr) return;
      const [t] = await translateTexts([name], from, otherLang(from), [], this.translator.translate, this.cache);
      if (l.list.name !== name || l.list.nameTr) return;
      l.list.nameTr = t;
      await this.commit(l, { touch: false });
      return;
    }
    if (target.startsWith('board:')) {
      const id = target.slice(6);
      const b = l.list.boards?.[id];
      if (!b || !b.name || !b.lang || b.nameTr) return;
      const name = b.name;
      const [t] = await translateTexts([name], b.lang, otherLang(b.lang), [], this.translator.translate, this.cache);
      const now = l.list.boards[id];
      if (now.name !== name || now.nameTr) return;
      now.nameTr = t;
      await this.commit(l, { touch: false });
      return;
    }
    const s = this.findSubject(l, target);
    if (!s || !s.lang || s.tr) return;
    const { title, description, conclusion, lang } = s;
    const [tt, td, tc] = await translateTexts([title, description, conclusion], lang, otherLang(lang), this.names(l), this.translator.translate, this.cache);
    const now = this.findSubject(l, target);
    if (!now || now.title !== title || now.description !== description || now.conclusion !== conclusion || now.tr) return; // edited meanwhile
    now.tr = { title: tt, description: td, conclusion: tc };
    await this.commit(l, { touch: false });
  }

  /** Translate what was written while translation was off or failing. */
  backfill(l) {
    if (!this.translator.translate) return;
    if (l.list.lang && !l.list.nameTr) this.schedule(l.list.key, '');
    for (const [id, b] of Object.entries(l.list.boards)) if (b.name && b.lang && !b.nameTr) this.schedule(l.list.key, `board:${id}`);
    for (const s of l.subjects) if (s.lang && !s.tr) this.schedule(l.list.key, s.id);
  }
}

// ---- checks and helpers ----

const defaultBoards = () => ({ backlog: { name: null, nameTr: null, lang: '' }, next: { name: null, nameTr: null, lang: '' } });

/** Lists saved before a field existed get its default. */
function normalize(l) {
  const d = defaultBoards();
  l.list.boards = l.list.boards && typeof l.list.boards === 'object' ? l.list.boards : d;
  for (const id of ['backlog', 'next']) {
    const b = l.list.boards[id];
    l.list.boards[id] = b && typeof b === 'object' ? { name: b.name || null, nameTr: b.nameTr || null, lang: b.lang || '' } : d[id];
  }
  for (const s of l.subjects) {
    if (typeof s.conclusion !== 'string') s.conclusion = '';
    if (s.tr && typeof s.tr.conclusion !== 'string') s.tr.conclusion = s.conclusion ? null : '';
  }
}

/** A board's name as people see it in English (null = the default). */
export function boardName(l, id) {
  const b = l.list.boards?.[id];
  const dflt = id === 'next' ? 'Next meeting' : 'Backlog';
  if (!b || !b.name) return dflt;
  return b.lang === 'zh' && b.nameTr ? `${b.nameTr} (${b.name})` : b.name;
}

function checkName(v, max, field, what) {
  if (typeof v !== 'string') throw bad(`bad_${field}`, `${what} is required.`);
  const s = v.replace(/\s+/g, ' ').trim();
  if (!s) throw bad(`bad_${field}`, `${what} is required.`);
  if ([...s].length > max) throw bad(`bad_${field}`, `${what} must be at most ${max} characters.`);
  return s;
}

function checkConclusion(v) {
  if (typeof v !== 'string') throw bad('bad_conclusion', 'conclusion must be text (Markdown).');
  const s = v.replace(/\r\n?/g, '\n');
  if ([...s].length > 20000) throw bad('bad_conclusion', 'conclusion must be at most 20 000 characters.');
  return s;
}

const textOf = (s) => `${s.title}\n${s.description}\n${s.conclusion || ''}`;

function checkTitle(v) {
  if (typeof v !== 'string') throw bad('bad_title', 'title is required.');
  const s = v.replace(/[\r\n]+/g, ' ').trim();
  if (!s) throw bad('bad_title', 'title is required.');
  if ([...s].length > 200) throw bad('bad_title', 'title must be at most 200 characters.');
  return s;
}

function checkDescription(v) {
  if (typeof v !== 'string') throw bad('bad_description', 'description must be text (Markdown).');
  const s = v.replace(/\r\n?/g, '\n');
  if ([...s].length > 50000) throw bad('bad_description', 'description must be at most 50 000 characters.');
  return s;
}

function checkBoard(v) {
  if (v !== 'backlog' && v !== 'next') throw bad('bad_board', 'board must be "backlog" or "next".');
  return v;
}

function checkPriority(v) {
  if (!Number.isInteger(v) || v < 0 || v > 4) throw bad('bad_priority', 'priority must be 0, 1, 2, 3 or 4.');
  return v;
}

/** People @-mentioned: @Name, case-insensitive, longest name first, not followed by a letter/digit. */
export function mentionsIn(people, text) {
  const sorted = [...people].sort((a, b) => b.name.length - a.name.length);
  const found = [];
  const lower = text.toLowerCase();
  for (let i = lower.indexOf('@'); i !== -1; i = lower.indexOf('@', i + 1)) {
    for (const p of sorted) {
      const n = p.name.toLowerCase();
      if (lower.startsWith(n, i + 1)) {
        const next = text.slice(i + 1 + p.name.length).match(/^./su)?.[0] || '';
        if (next && /[\p{L}\p{N}]/u.test(next)) continue;
        if (!found.includes(p.id)) found.push(p.id);
        i += p.name.length;
        break;
      }
    }
  }
  return found;
}

/**
 * What a board shows, in the default order (priority desc, then most recently changed), children under
 * their parent. discussed: false = the board itself; true = its Discussed list. A discussed parent takes
 * its children with it; a sub-subject discussed alone shows in that list on its own.
 */
export function ordered(subjects, board, discussed = false) {
  const cmp = (a, b) => (b.priority - a.priority) || (b.updatedAt - a.updatedAt);
  const byId = new Map(subjects.map((s) => [s.id, s]));
  const onBoard = subjects.filter((s) => s.board === board);
  if (!discussed) {
    const top = onBoard.filter((s) => !s.parentId && !s.discussed).sort(cmp);
    return top.map((s) => ({ s, children: onBoard.filter((c) => c.parentId === s.id && !c.discussed).sort(cmp) }));
  }
  const top = onBoard.filter((s) => s.discussed && (!s.parentId || !byId.get(s.parentId)?.discussed)).sort(cmp);
  return top.map((s) => ({ s, children: s.parentId ? [] : onBoard.filter((c) => c.parentId === s.id).sort(cmp) }));
}
