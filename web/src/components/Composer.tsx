import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Board, Subject } from '../types';
import { langAttr, t } from '../lib/i18n';
import { COMMANDS, type Command, matchPeople, matchSubjects, tokenAt } from '../lib/suggest';
import { downsize, imageFiles } from '../lib/images';
import { showToast } from '../lib/toast';
import { boardTree } from '../lib/order';
import { getItem, setItem } from '../lib/local';
import { IconImage, IconNest, IconPlus, IconX } from '../icons';
import { displayed, useList } from './context';
import { Avatar } from './Avatar';
import { Match, Pop, type PopRow } from './Pop';
import { PrioMark, prioLabel } from './Prio';
import { preloadEditor, useEditorModule } from './LazyEditor';
import type { MdEditorApi } from '../editor/MdEditor';

interface Draft {
  title: string;
  desc: string;
  target: Board | null;
  priority: number;
  parentId: string | null;
}

type Mode =
  | null
  | { kind: '@'; start: number; query: string }
  | { kind: '/'; start: number; query: string }
  | { kind: 'parent'; start: number; query: string };

const CMD_ORDER: Command[] = ['subtalk', 'next', 'backlog', 'p1', 'p2', 'p3', 'urgent'];
const CMD_PRIO: Partial<Record<Command, number>> = { p1: 1, p2: 2, p3: 3, urgent: 4 };

export function Composer({ board }: { board: Board }) {
  const { store, state, lang, requireMe, boardVars } = useList();
  // A subject being written is kept on this device until it is added or cleared, so a reload,
  // a closed tab or a crash never loses it.
  const draftKey = `draft:${state.list.key}:${board}`;
  const draft = useRef(getItem<Draft | null>(draftKey, null)).current;
  const [title, setTitle] = useState(draft?.title || '');
  const [desc, setDesc] = useState(draft?.desc || '');
  const [descFocus, setDescFocus] = useState(false);
  const [target, setTarget] = useState<Board | null>(draft?.target || null);
  const [priority, setPriority] = useState(draft?.priority || 0);
  const [parent, setParent] = useState<Subject | null>(() => (draft?.parentId && state.subjects.find((x) => x.id === draft.parentId)) || null);
  useEffect(() => {
    const d: Draft = { title, desc, target, priority, parentId: parent?.id || null };
    setItem(draftKey, title || desc.trim() || target || priority || parent ? d : null);
  }, [title, desc, target, priority, parent]);
  const [mode, setMode] = useState<Mode>(null);
  const [active, setActive] = useState(0);
  const [uploading, setUploading] = useState(0);
  const [filedrop, setFiledrop] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const editorApi = useRef<MdEditorApi | null>(null);
  const caretAfter = useRef<number | null>(null);

  const open = !!(title.trim() || desc.trim() || descFocus || priority || parent || target || uploading || mode?.kind === 'parent');
  const editor = useEditorModule(open);

  useLayoutEffect(() => {
    if (caretAfter.current != null && input.current && document.activeElement === input.current) {
      input.current.setSelectionRange(caretAfter.current, caretAfter.current);
    }
    caretAfter.current = null;
  }, [title]);

  const titleOf = (s: Subject) => displayed(s, lang, false).title;

  // what the pop-over offers for the word being typed
  let rows: PopRow[] = [];
  let pick: ((key: string) => void) | null = null;
  let label: string | undefined;
  let empty: string | undefined;
  if (mode?.kind === '@') {
    const people = matchPeople(state.people, mode.query);
    rows = people.map((p) => ({
      key: p.id,
      content: (
        <>
          <Avatar person={p} size="sm" />
          <Match text={p.name} query={mode.query} lang={langAttr(p.name)} />
        </>
      ),
    }));
    pick = (id) => {
      const p = people.find((x) => x.id === id);
      if (p) replaceWord(mode.start, '@' + p.name + ' ');
    };
  } else if (mode?.kind === '/') {
    const q = mode.query.toLowerCase();
    const cmds = CMD_ORDER.filter((c) => c.startsWith(q));
    const moves = cmds.filter((c) => !CMD_PRIO[c]);
    const prios = cmds.filter((c) => CMD_PRIO[c]);
    const row = (c: Command): PopRow => ({
      key: c,
      content: (
        <>
          <span class="q-pop__cmd">/{c}</span>
          <span class="q-pop__hint">{CMD_PRIO[c] ? prioLabel(CMD_PRIO[c]!) : t(('cmd.' + c) as any, boardVars)}</span>
          {CMD_PRIO[c] ? <PrioMark value={CMD_PRIO[c]!} /> : null}
        </>
      ),
    });
    rows = [...moves.map(row), ...(moves.length && prios.length ? [{ key: 'sep', sep: true }] : []), ...prios.map(row)];
    pick = (c) => runCommand(c as Command, mode.start);
  } else if (mode?.kind === 'parent') {
    const all = [...boardTree(state.subjects, 'backlog'), ...boardTree(state.subjects, 'next')].flatMap((n) => [n.subject, ...n.children]);
    const found = matchSubjects(all, mode.query, titleOf);
    rows = found.map((s) => ({
      key: s.id,
      content: (
        <>
          <span class="q-pop__mark">
            <PrioMark value={s.priority} />
          </span>
          <Match text={titleOf(s)} query={mode.query.trim()} lang={langAttr(titleOf(s))} />
          <span class="q-pop__hint q-pop__hint--end">{boardVars[s.board]}</span>
        </>
      ),
    }));
    label = t('composer.pickParent');
    empty = t('composer.noParent');
    pick = (id) => {
      const s = found.find((x) => x.id === id);
      if (!s) return;
      const caret = input.current?.selectionStart ?? title.length;
      setTitle(title.slice(0, mode.start) + title.slice(caret));
      caretAfter.current = mode.start;
      setParent(s);
      setMode(null);
    };
  }
  const selectable = rows.filter((r) => !r.sep);

  function replaceWord(start: number, insert: string) {
    const caret = input.current?.selectionStart ?? title.length;
    setTitle(title.slice(0, start) + insert + title.slice(caret));
    caretAfter.current = start + insert.length;
    setMode(null);
  }

  function runCommand(c: Command, start: number) {
    replaceWord(start, '');
    if (c === 'subtalk') {
      setMode({ kind: 'parent', start, query: '' });
      setActive(0);
    } else if (c === 'next' || c === 'backlog') {
      setTarget(c === board ? null : c);
    } else {
      setPriority(CMD_PRIO[c] || 0);
    }
  }

  const refreshMode = (value: string, caret: number) => {
    if (mode?.kind === 'parent') {
      if (caret < mode.start) return setMode(null);
      setMode({ ...mode, query: value.slice(mode.start, caret) });
      setActive(0);
      return;
    }
    const tok = tokenAt(value, caret);
    if (!tok) return setMode(null);
    if (tok.kind === '/' && !COMMANDS.some((c) => c.startsWith(tok.query.toLowerCase()))) return setMode(null);
    if (tok.kind === '@' && !matchPeople(state.people, tok.query).length) return setMode(null);
    setMode({ kind: tok.kind, start: tok.start, query: tok.query });
    setActive(0);
  };

  const reset = () => {
    setTitle('');
    setDesc('');
    editorApi.current?.setValue('');
    setTarget(null);
    setPriority(0);
    setParent(null);
    setMode(null);
  };

  const submit = async () => {
    const tt = title.replace(/\s+/g, ' ').trim();
    if (!tt) return input.current?.focus();
    const me = await requireMe();
    if (!me) return;
    const description = (editorApi.current ? editorApi.current.value() : desc).trim();
    store.addSubject({
      title: tt.slice(0, 200),
      description,
      board: parent ? parent.board : target || board,
      priority,
      parentId: parent ? parent.id : null,
    });
    reset();
    input.current?.focus();
  };

  const uploadFiles = async (files: File[], at?: number) => {
    for (const f of files) {
      setUploading((n) => n + 1);
      try {
        const url = await store.upload(await downsize(f, 1600));
        if (editorApi.current) editorApi.current.insertImage(url, at);
        else setDesc((cur) => (cur.trim() ? cur.replace(/\s*$/, '\n') : '') + `![](${url})`);
        at = undefined;
      } catch (e) {
        console.warn(e);
        showToast({ text: t('toast.uploadFailed') });
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const popTop = input.current ? input.current.offsetTop + input.current.offsetHeight + 2 : 46;

  return (
    <form
      class={'q-composer' + (open ? ' q-composer--open' : '') + (filedrop ? ' q-composer--filedrop' : '')}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onDragOver={(e) => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
          e.preventDefault();
          setFiledrop(true);
        }
      }}
      onDragLeave={(e) => {
        if (!(e.currentTarget as Node).contains(e.relatedTarget as Node)) setFiledrop(false);
      }}
      onDrop={(e) => {
        setFiledrop(false);
        const files = imageFiles(e.dataTransfer?.files);
        if (files.length && !(e.target as Element).closest('.cm-editor')) {
          e.preventDefault();
          uploadFiles(files);
        }
      }}
    >
      <IconPlus class="q-composer__plus" />
      <input
        ref={input}
        class="q-composer__title"
        value={title}
        placeholder={t('composer.placeholder')}
        aria-label={t('composer.placeholder')}
        enterkeyhint="done"
        maxLength={200}
        onFocus={() => preloadEditor()}
        onInput={(e) => {
          const el = e.target as HTMLInputElement;
          setTitle(el.value);
          refreshMode(el.value, el.selectionStart ?? el.value.length);
        }}
        onClick={(e) => {
          const el = e.target as HTMLInputElement;
          if (mode?.kind !== 'parent') refreshMode(el.value, el.selectionStart ?? 0);
        }}
        onBlur={() => setTimeout(() => setMode((m) => (m && m.kind !== 'parent' ? null : m)), 150)}
        onKeyDown={(e) => {
          if (e.isComposing || e.keyCode === 229) return;
          if (mode && (selectable.length || mode.kind === 'parent')) {
            if (e.key === 'ArrowDown' && selectable.length) {
              e.preventDefault();
              return setActive((i) => (i + 1) % selectable.length);
            }
            if (e.key === 'ArrowUp' && selectable.length) {
              e.preventDefault();
              return setActive((i) => (i - 1 + selectable.length) % selectable.length);
            }
            if ((e.key === 'Enter' || e.key === 'Tab') && selectable.length && pick) {
              e.preventDefault();
              return pick(selectable[Math.min(active, selectable.length - 1)].key);
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              return setMode(null);
            }
            if (e.key === 'Enter' && mode.kind === 'parent') {
              e.preventDefault();
              return;
            }
          }
          if (e.key === 'Enter' && e.shiftKey) {
            e.preventDefault();
            setDescFocus(true);
            preloadEditor().then(() => requestAnimationFrame(() => editorApi.current?.focus(true)));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            submit();
          } else if (e.key === 'Escape' && open) {
            reset();
            input.current?.blur();
          } else if (e.key === 'Backspace' && !title) {
            if (parent) setParent(null);
            else if (priority) setPriority(0);
            else if (target) setTarget(null);
          }
        }}
        onPaste={(e) => {
          const files = imageFiles(e.clipboardData?.files?.length ? e.clipboardData.files : e.clipboardData?.items);
          if (files.length) {
            e.preventDefault();
            uploadFiles(files);
          }
        }}
      />
      {open && (
        <button type="submit" class="q-btn q-btn--primary q-composer__add" disabled={!title.trim()}>
          {t('composer.add')}
        </button>
      )}
      <div class="q-composer__more">
        <div class="q-composer__chips">
          {priority > 0 && (
            <span class="q-chip">
              <PrioMark value={priority} />
              <button type="button" class="q-chip__x" aria-label={t('composer.remove')} onClick={() => setPriority(0)}>
                <IconX />
              </button>
            </span>
          )}
          {target && !parent && (
            <span class="q-chip">
              <span class="q-chip__text">{boardVars[target]}</span>
              <button type="button" class="q-chip__x" aria-label={t('composer.remove')} onClick={() => setTarget(null)}>
                <IconX />
              </button>
            </span>
          )}
          {parent && (
            <span class="q-chip">
              <IconNest class="q-icon--sm" />
              <span class="q-chip__text" lang={langAttr(titleOf(parent))}>
                {titleOf(parent)}
              </span>
              <button type="button" class="q-chip__x" aria-label={t('composer.remove')} onClick={() => setParent(null)}>
                <IconX />
              </button>
            </span>
          )}
        </div>
        {open &&
          (editor ? (
            <editor.MdEditor
              class="q-composer__desc"
              initial={desc}
              placeholder={t('composer.desc')}
              people={() => store.view?.people || []}
              me={() => store.me}
              apiRef={editorApi}
              onChange={setDesc}
              onFocus={() => setDescFocus(true)}
              onBlur={() => setDescFocus(false)}
              onSubmit={submit}
              onEscape={() => input.current?.focus()}
              onFiles={uploadFiles}
            />
          ) : (
            <div class="q-composer__desc" />
          ))}
        <div class="q-composer__bar">
          <button
            type="button"
            class="q-iconbtn"
            aria-label={t('editor.addPicture')}
            data-tip={t('editor.addPicture')}
            onClick={() => fileRef.current?.click()}
          >
            <IconImage />
          </button>
          <span class="q-composer__hint">{uploading > 0 ? t('composer.uploading') : t('composer.hint')}</span>
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const el = e.target as HTMLInputElement;
          const files = imageFiles(el.files);
          el.value = '';
          if (files.length) uploadFiles(files);
        }}
      />
      {mode && (selectable.length > 0 || mode.kind === 'parent') && pick && (
        <Pop
          rows={rows}
          active={Math.min(active, Math.max(0, selectable.length - 1))}
          onPick={pick}
          label={label}
          empty={empty}
          style={{ left: 'var(--q-margin)', top: popTop + 'px' }}
        />
      )}
    </form>
  );
}
