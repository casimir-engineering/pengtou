// Obsidian-style live preview for CodeMirror 6: Markdown syntax is hidden and rendered in place,
// except where the caret is. Typography comes from the same `.md` classes as the read view.
import { syntaxTree } from '@codemirror/language';
import type { Range } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import type { SyntaxNodeRef } from '@lezer/common';
import type { Person } from '../types';
import { mentionRegex } from '../lib/mentions';
import { isOwnImage } from '../lib/markdown';

const hide = Decoration.replace({});
const markSyntax = Decoration.mark({ class: 'md-mark' });
const line = (cls: string) => Decoration.line({ class: cls });
const mark = (cls: string) => Decoration.mark({ class: cls });

class CheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }
  eq(o: CheckboxWidget) {
    return o.checked === this.checked;
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement('span');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = this.checked;
    box.addEventListener('mousedown', (e) => e.preventDefault());
    box.addEventListener('click', (e) => {
      e.preventDefault();
      const pos = view.posAtDOM(wrap);
      // the widget stands for "- [ ] " (or "[ ] " after a number): the box character follows "["
      const l = view.state.doc.lineAt(pos);
      const idx = l.text.indexOf('[', pos - l.from);
      if (idx < 0) return;
      const at = l.from + idx + 1;
      const cur = view.state.sliceDoc(at, at + 1);
      view.dispatch({ changes: { from: at, to: at + 1, insert: cur === ' ' ? 'x' : ' ' } });
    });
    wrap.appendChild(box);
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

class ImageWidget extends WidgetType {
  constructor(readonly src: string, readonly alt: string) {
    super();
  }
  eq(o: ImageWidget) {
    return o.src === this.src && o.alt === this.alt;
  }
  toDOM() {
    const wrap = document.createElement('span');
    wrap.className = 'md-img-wrap';
    const img = document.createElement('img');
    img.className = 'md-img';
    img.alt = this.alt;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = this.src;
    wrap.appendChild(img);
    return wrap;
  }
  ignoreEvent() {
    return false;
  }
}

class RuleWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const s = document.createElement('span');
    s.className = 'md-hr';
    s.style.display = 'block';
    return s;
  }
  ignoreEvent() {
    return false;
  }
}

function build(view: EditorView, people: () => Person[], me: () => string | null): DecorationSet {
  const { state } = view;
  const doc = state.doc;
  const focused = view.hasFocus;
  const ranges = state.selection.ranges;
  const out: Range<Decoration>[] = [];

  const touches = (from: number, to: number) => focused && ranges.some((r) => r.from <= to && r.to >= from);
  const lineActive = (pos: number) => {
    if (!focused) return false;
    const l = doc.lineAt(pos);
    return touches(l.from, l.to);
  };
  const hideWithSpace = (from: number, to: number) => {
    const l = doc.lineAt(to);
    const end = to < l.to && doc.sliceString(to, to + 1) === ' ' ? to + 1 : to;
    if (end > from) out.push(hide.range(from, end));
  };
  const children = (node: SyntaxNodeRef, name: string) => node.node.getChildren(name);
  const syntax = (from: number, to: number) => {
    const l = doc.lineAt(to);
    const end = to < l.to && doc.sliceString(to, to + 1) === ' ' ? to + 1 : to;
    if (end > from) out.push(markSyntax.range(from, end));
  };
  const lineDecoAll = (from: number, to: number, cls: string) => {
    for (let p = from; p <= to; ) {
      const l = doc.lineAt(p);
      out.push(line(cls).range(l.from));
      p = l.to + 1;
    }
  };

  for (const vr of view.visibleRanges) {
    syntaxTree(state).iterate({
      from: vr.from,
      to: vr.to,
      enter(node) {
        const name = node.name;
        const h = /^ATXHeading(\d)$/.exec(name);
        if (h) {
          out.push(line('md-line md-h' + Math.min(3, Number(h[1]))).range(doc.lineAt(node.from).from));
          const active = lineActive(node.from);
          for (const m of children(node, 'HeaderMark')) {
            if (active) syntax(m.from, m.to);
            else hideWithSpace(m.from, m.to);
          }
          return;
        }
        const sh = /^SetextHeading(\d)$/.exec(name);
        if (sh) {
          out.push(line('md-line md-h' + sh[1]).range(doc.lineAt(node.from).from));
          if (!touches(node.from, node.to)) for (const m of children(node, 'HeaderMark')) {
            const l = doc.lineAt(m.from);
            out.push(line('md-setext-mark').range(l.from));
            out.push(hide.range(m.from, m.to));
          }
          return;
        }
        switch (name) {
          case 'StrongEmphasis':
          case 'Emphasis':
          case 'Strikethrough':
          case 'InlineCode': {
            const cls =
              name === 'StrongEmphasis' ? 'md-strong' : name === 'Emphasis' ? 'md-em' : name === 'Strikethrough' ? 'md-del' : 'md-code';
            out.push(mark(cls).range(node.from, node.to));
            const markName = name === 'InlineCode' ? 'CodeMark' : name === 'Strikethrough' ? 'StrikethroughMark' : 'EmphasisMark';
            const shown = touches(node.from, node.to);
            for (const m of children(node, markName)) out.push((shown ? markSyntax : hide).range(m.from, m.to));
            return name === 'InlineCode' ? false : undefined;
          }
          case 'Link': {
            const marks = children(node, 'LinkMark');
            const url = children(node, 'URL')[0];
            if (marks.length >= 2) out.push(mark('md-link').range(marks[0].to, marks[1].from));
            else out.push(mark('md-link').range(node.from, node.to));
            if (marks.length >= 2) {
              const d = touches(node.from, node.to) ? markSyntax : hide;
              out.push(d.range(marks[0].from, marks[0].to));
              out.push(d.range(marks[1].from, node.to));
            }
            void url;
            return false;
          }
          case 'Autolink':
          case 'URL': {
            if (node.node.parent?.name === 'Link' || node.node.parent?.name === 'Image') return;
            out.push(mark('md-link').range(node.from, node.to));
            return false;
          }
          case 'Image': {
            const url = children(node, 'URL')[0];
            const src = url ? doc.sliceString(url.from, url.to) : '';
            const marks = children(node, 'LinkMark');
            const alt = marks.length >= 2 ? doc.sliceString(marks[0].to, marks[1].from) : '';
            if (!touches(node.from, node.to) && src && isOwnImage(src)) {
              out.push(Decoration.replace({ widget: new ImageWidget(src, alt) }).range(node.from, node.to));
            } else {
              out.push(markSyntax.range(node.from, node.to));
            }
            return false;
          }
          case 'Blockquote': {
            lineDecoAll(node.from, node.to, 'md-line md-quote');
            return;
          }
          case 'QuoteMark': {
            if (lineActive(node.from)) syntax(node.from, node.to);
            else hideWithSpace(node.from, node.to);
            return;
          }
          case 'ListItem': {
            const l = doc.lineAt(node.from);
            const listName = node.node.parent?.name;
            const lm = children(node, 'ListMark')[0];
            if (!lm) return;
            const task = children(node, 'Task')[0];
            const tm = task ? task.getChild('TaskMarker') : null;
            const spaceAfter = (to: number) => (to < l.to && doc.sliceString(to, to + 1) === ' ' ? to + 1 : to);
            if (tm) {
              const checked = /x/i.test(doc.sliceString(tm.from, tm.to));
              out.push(line('md-line md-task' + (checked ? ' md-task--done' : '')).range(l.from));
              if (touches(lm.from, tm.to)) syntax(lm.from, spaceAfter(tm.to));
              else out.push(Decoration.replace({ widget: new CheckboxWidget(checked) }).range(lm.from, spaceAfter(tm.to)));
            } else if (listName === 'OrderedList') {
              out.push(line('md-line md-ol').range(l.from));
              out.push(mark('md-num').range(lm.from, lm.to));
              const sp = spaceAfter(lm.to);
              if (sp > lm.to) out.push(hide.range(lm.to, sp));
            } else {
              // One dash only: the drawn bullet, or (caret on the mark) the typed mark in its place.
              const raw = touches(lm.from, lm.to);
              out.push(line('md-line md-li' + (raw ? ' md-li--raw' : '')).range(l.from));
              if (raw) out.push(mark('md-mark md-li-mark').range(lm.from, lm.to));
              else out.push(hide.range(lm.from, spaceAfter(lm.to)));
            }
            return;
          }
          case 'FencedCode':
          case 'CodeBlock': {
            lineDecoAll(node.from, node.to, 'md-line md-pre');
            if (name === 'FencedCode') {
              for (const m of children(node, 'CodeMark')) out.push(markSyntax.range(m.from, m.to));
              const info = children(node, 'CodeInfo')[0];
              if (info) out.push(markSyntax.range(info.from, info.to));
            }
            return false;
          }
          case 'HorizontalRule': {
            if (!lineActive(node.from)) out.push(Decoration.replace({ widget: new RuleWidget() }).range(node.from, node.to));
            return;
          }
        }
        return;
      },
    });

    // @mentions of people on this list
    const { re, byName } = mentionRegex(people());
    const meId = me();
    if (re) {
      const text = doc.sliceString(vr.from, vr.to);
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) {
        const from = vr.from + m.index;
        const to = from + m[0].length;
        let inCode = false;
        for (let n: any = syntaxTree(state).resolveInner(from, 1); n; n = n.parent) {
          if (/Code|URL|Image/.test(n.name)) {
            inCode = true;
            break;
          }
        }
        if (!inCode) {
          const p = byName.get(m[1].toLowerCase());
          out.push(mark(p && p.id === meId ? 'q-mention q-mention--me' : 'q-mention').range(from, to));
        }
      }
    }
  }
  return Decoration.set(out, true);
}

export function livePreview(people: () => Person[], me: () => string | null = () => null) {
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      stale = false;
      constructor(view: EditorView) {
        this.decorations = build(view, people, me);
      }
      update(u: ViewUpdate) {
        // never redraw decorations in the middle of an IME composition (Chinese input)
        if (u.view.composing) {
          this.decorations = this.decorations.map(u.changes);
          this.stale = true;
          return;
        }
        if (
          this.stale ||
          u.docChanged ||
          u.selectionSet ||
          u.viewportChanged ||
          u.focusChanged ||
          syntaxTree(u.startState) !== syntaxTree(u.state)
        ) {
          this.stale = false;
          this.decorations = build(u.view, people, me);
        }
      }
    },
    { decorations: (v) => v.decorations },
  );
  const afterComposition = EditorView.domEventHandlers({
    compositionend(_e, view) {
      setTimeout(() => {
        if (!view.composing) view.dispatch({});
      }, 0);
      return false;
    },
  });
  return [plugin, afterComposition];
}
