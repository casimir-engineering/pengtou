// The live Markdown editor (CodeMirror 6 + live preview), used by the composer and by the card editor.
import { useEffect, useRef, useState } from 'preact/hooks';
import { EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap, placeholder as cmPlaceholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdownKeymap, markdownLanguage } from '@codemirror/lang-markdown';
import { LanguageSupport } from '@codemirror/language';
import type { Person } from '../types';
import { imageFiles } from '../lib/images';
import { matchPeople } from '../lib/suggest';
import { langAttr } from '../lib/i18n';
import { Avatar } from '../components/Avatar';
import { Match, Pop } from '../components/Pop';
import { livePreview } from './livePreview';

export interface MdEditorApi {
  /** Focus the editor; true puts the caret at the end, a number at that place in the text. */
  focus(at?: boolean | number): void;
  value(): string;
  setValue(v: string): void;
  /** Insert a picture's Markdown on its own line at pos (or the caret). */
  insertImage(url: string, pos?: number): void;
  hasFocus(): boolean;
}

interface Props {
  initial: string;
  placeholder: string;
  people: () => Person[];
  me: () => string | null;
  /** Class of the element around the editor (it must be position: relative). */
  class?: string;
  apiRef?: { current: MdEditorApi | null };
  onChange?: (doc: string) => void;
  onBlur?: () => void;
  onFocus?: () => void;
  /** ⌘↵ / Ctrl+↵ */
  onSubmit?: () => void;
  onEscape?: () => void;
  onFiles?: (files: File[], pos?: number) => void;
  autoFocus?: boolean;
}

const theme = EditorView.theme({
  '&': { fontSize: 'inherit', color: 'inherit', backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: 'inherit', overflow: 'visible' },
  '.cm-content': { padding: '0', caretColor: 'var(--q-accent)', fontFamily: 'inherit' },
  '.cm-line': { padding: '0.12em 0' },
  '.cm-placeholder': { color: 'var(--q-ink-4)' },
  // CodeMirror's zero-width <img> caret helpers must not pick up the picture styles of .md
  '.cm-content img.cm-widgetBuffer': { display: 'inline', width: '0', height: 'auto', border: 'none', margin: '0', padding: '0', boxShadow: 'none', background: 'none' },
});

interface Mention {
  from: number;
  query: string;
  people: Person[];
  left: number;
  top: number;
}

export function MdEditor(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [mention, setMention] = useState<Mention | null>(null);
  const [active, setActive] = useState(0);
  const mentionRef = useRef<Mention | null>(null);
  const activeRef = useRef(0);
  const propsRef = useRef(props);
  propsRef.current = props;
  mentionRef.current = mention;
  activeRef.current = active;

  const pickMention = (person: Person) => {
    const view = viewRef.current;
    const m = mentionRef.current;
    if (!view || !m) return;
    const head = view.state.selection.main.head;
    const ins = '@' + person.name + ' ';
    view.dispatch({ changes: { from: m.from, to: head, insert: ins }, selection: { anchor: m.from + ins.length } });
    setMention(null);
    view.focus();
  };

  const findMention = (view: EditorView) => {
    if (view.composing || !view.hasFocus) return setMention(null);
    const sel = view.state.selection.main;
    if (!sel.empty) return setMention(null);
    const l = view.state.doc.lineAt(sel.head);
    const before = l.text.slice(0, sel.head - l.from);
    const m = /(^|[\s(（，,])@([^\s@]*)$/u.exec(before);
    if (!m) return setMention(null);
    const people = matchPeople(propsRef.current.people(), m[2]);
    if (!people.length) return setMention(null);
    const from = sel.head - m[2].length - 1;
    const c = view.coordsAtPos(from);
    const h = host.current!.getBoundingClientRect();
    if (!c) return setMention(null);
    const left = Math.max(0, Math.min(c.left - h.left, h.width - 220));
    const prev = mentionRef.current;
    if (!prev || prev.query !== m[2]) setActive(0);
    setMention({ from, query: m[2], people, left, top: c.bottom - h.top + 4 });
  };

  useEffect(() => {
    const popKeys = Prec.highest(
      keymap.of([
        {
          key: 'ArrowDown',
          run: () => {
            const m = mentionRef.current;
            if (!m) return false;
            setActive((activeRef.current + 1) % m.people.length);
            return true;
          },
        },
        {
          key: 'ArrowUp',
          run: () => {
            const m = mentionRef.current;
            if (!m) return false;
            setActive((activeRef.current - 1 + m.people.length) % m.people.length);
            return true;
          },
        },
        {
          key: 'Enter',
          run: () => {
            const m = mentionRef.current;
            if (!m) return false;
            pickMention(m.people[activeRef.current] || m.people[0]);
            return true;
          },
        },
        {
          key: 'Tab',
          run: () => {
            const m = mentionRef.current;
            if (!m) return false;
            pickMention(m.people[activeRef.current] || m.people[0]);
            return true;
          },
        },
        {
          key: 'Escape',
          run: () => {
            if (mentionRef.current) {
              setMention(null);
              return true;
            }
            propsRef.current.onEscape?.();
            return !!propsRef.current.onEscape;
          },
        },
        {
          key: 'Mod-Enter',
          run: () => {
            propsRef.current.onSubmit?.();
            return !!propsRef.current.onSubmit;
          },
        },
      ]),
    );
    const view = new EditorView({
      parent: mount.current!,
      state: EditorState.create({
        doc: props.initial,
        extensions: [
          history(),
          // Markdown without embedded HTML/code languages keeps this chunk small
          new LanguageSupport(markdownLanguage),
          popKeys,
          Prec.high(keymap.of(markdownKeymap)),
          keymap.of([indentWithTab, ...historyKeymap, ...defaultKeymap]),
          EditorView.lineWrapping,
          theme,
          cmPlaceholder(props.placeholder),
          livePreview(
            () => propsRef.current.people(),
            () => propsRef.current.me(),
          ),
          EditorView.contentAttributes.of({
            class: 'md md--editor',
            spellcheck: 'true',
            autocapitalize: 'sentences',
            'aria-label': props.placeholder,
            'aria-multiline': 'true',
          }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) propsRef.current.onChange?.(u.state.doc.toString());
            if (u.focusChanged) {
              if (u.view.hasFocus) propsRef.current.onFocus?.();
              else {
                setMention(null);
                propsRef.current.onBlur?.();
              }
            }
            if (u.docChanged || u.selectionSet || u.focusChanged) findMention(u.view);
          }),
          EditorView.domEventHandlers({
            paste(e) {
              const files = imageFiles(e.clipboardData?.files?.length ? e.clipboardData.files : e.clipboardData?.items);
              if (!files.length || !propsRef.current.onFiles) return false;
              e.preventDefault();
              propsRef.current.onFiles(files);
              return true;
            },
            drop(e, v) {
              const files = imageFiles(e.dataTransfer?.files);
              if (!files.length || !propsRef.current.onFiles) return false;
              e.preventDefault();
              propsRef.current.onFiles(files, v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? undefined);
              return true;
            },
          }),
        ],
      }),
    });
    viewRef.current = view;
    const api: MdEditorApi = {
      focus(at) {
        view.focus();
        const len = view.state.doc.length;
        if (at === true) view.dispatch({ selection: { anchor: len } });
        else if (typeof at === 'number') view.dispatch({ selection: { anchor: Math.max(0, Math.min(len, at)) }, scrollIntoView: true });
      },
      value: () => view.state.doc.toString(),
      setValue(v) {
        view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: v } });
      },
      insertImage(url, at) {
        const pos = at ?? view.state.selection.main.head;
        const l = view.state.doc.lineAt(pos);
        const before = l.text.trim() && pos > l.from ? '\n' : '';
        const after = l.text.trim() && pos < l.to ? '\n' : '';
        const md = `${before}![](${url})${after}`;
        view.dispatch({ changes: { from: pos, insert: md }, selection: { anchor: pos + md.length }, scrollIntoView: true });
      },
      hasFocus: () => view.hasFocus,
    };
    if (props.apiRef) props.apiRef.current = api;
    if (props.autoFocus) requestAnimationFrame(() => api.focus(true));
    return () => {
      if (props.apiRef) props.apiRef.current = null;
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  return (
    <div class={props.class} style={props.class ? undefined : { position: 'relative' }} ref={host}>
      <div ref={mount} />
      {mention && (
        <Pop
          style={{ left: mention.left + 'px', top: mention.top + 'px' }}
          active={active}
          onPick={(id) => {
            const p = mention.people.find((x) => x.id === id);
            if (p) pickMention(p);
          }}
          rows={mention.people.map((p) => ({
            key: p.id,
            content: (
              <>
                <Avatar person={p} size="sm" />
                <Match text={p.name} query={mention.query} lang={langAttr(p.name)} />
              </>
            ),
          }))}
        />
      )}
    </div>
  );
}
