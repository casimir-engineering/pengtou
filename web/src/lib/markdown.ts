import { Marked } from 'marked';
import DOMPurify from 'dompurify';
import type { Person } from '../types';
import { mentionRegex } from './mentions';

const marked = new Marked({ gfm: true, breaks: true, async: false });

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.nodeName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

/** Only pictures served by our own host may load: no request ever leaves for another host. */
export function isOwnImage(src: string): boolean {
  if (!src) return false;
  if (src.startsWith('/') && !src.startsWith('//')) return true;
  try {
    return new URL(src, location.href).origin === location.origin;
  } catch {
    return false;
  }
}

function decorate(root: DocumentFragment | HTMLElement, people: Person[], me?: string | null) {
  root.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src') || '';
    if (!isOwnImage(src)) {
      const a = document.createElement('a');
      a.href = src;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = img.getAttribute('alt') || src;
      img.replaceWith(a);
      return;
    }
    img.setAttribute('loading', 'lazy');
    img.setAttribute('decoding', 'async');
  });
  let i = 0;
  root.querySelectorAll('input[type="checkbox"]').forEach((box) => {
    box.removeAttribute('disabled');
    box.setAttribute('data-task', String(i++));
    const li = box.closest('li');
    if (li) {
      li.classList.add('md-task');
      if ((box as HTMLInputElement).hasAttribute('checked')) li.classList.add('md-task--done');
    }
  });

  const { re, byName } = mentionRegex(people);
  if (!re) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  let n: Node | null;
  while ((n = walker.nextNode())) {
    const p = (n as Text).parentElement;
    if (p && p.closest('code, pre, a')) continue;
    if ((n as Text).data.includes('@')) texts.push(n as Text);
  }
  for (const node of texts) {
    const data = node.data;
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    let last = 0;
    const frag = document.createDocumentFragment();
    while ((m = re.exec(data))) {
      const person = byName.get(m[1].toLowerCase());
      if (!person) continue;
      if (m.index > last) frag.appendChild(document.createTextNode(data.slice(last, m.index)));
      const chip = document.createElement('span');
      chip.className = person.id === me ? 'q-mention q-mention--me' : 'q-mention';
      chip.setAttribute('data-person', person.id);
      // read as a name; the @ is only what is typed to call someone
      chip.textContent = person.name;
      frag.appendChild(chip);
      last = m.index + m[0].length;
    }
    if (last === 0) continue;
    if (last < data.length) frag.appendChild(document.createTextNode(data.slice(last)));
    node.replaceWith(frag);
  }
}

const cache = new Map<string, string>();

export function renderMarkdown(src: string, people: Person[], me?: string | null): string {
  const key = people.map((p) => p.name).join('\u0001') + '\u0002' + (me || '') + '\u0000' + src;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const raw = marked.parse(src || '') as string;
  const clean = DOMPurify.sanitize(raw, { ADD_ATTR: ['target'] });
  const tpl = document.createElement('template');
  tpl.innerHTML = clean;
  decorate(tpl.content, people, me);
  const out = tpl.innerHTML;
  if (cache.size > 400) cache.clear();
  cache.set(key, out);
  return out;
}

/** Inline rendering for single-line text (titles): mentions only, everything else as text. */
export function renderInline(text: string, people: Person[], me?: string | null): string {
  const tpl = document.createElement('template');
  tpl.content.appendChild(document.createTextNode(text));
  decorate(tpl.content, people, me);
  return tpl.innerHTML;
}

/** Toggle the n-th GFM task box in a Markdown source. */
export function toggleTask(src: string, index: number): string {
  let i = 0;
  return src.replace(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/gm, (all, a, mark, b) => {
    if (i++ !== index) return all;
    return a + (mark === ' ' ? 'x' : ' ') + b;
  });
}

/**
 * The start of a description for the preview on a folded card: its first lines as they are, so the
 * preview is rendered like the full text (headings, lists, quotes), minus pictures.
 */
export function previewMarkdown(src: string): string {
  const out: string[] = [];
  let filled = 0;
  for (const raw of (src || '').split('\n')) {
    const l = raw.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
    if (l.trim()) filled++;
    else if (raw.trim()) continue; // a line that was only a picture
    out.push(l);
    if (filled >= 6) break;
  }
  return out.join('\n').trim();
}

/**
 * The description flattened to one paragraph for the two-line preview on a closed card:
 * block marks, pictures and code blocks dropped, inline formatting and mentions kept.
 */
export function excerptMarkdown(src: string): string {
  const out: string[] = [];
  let fence = false;
  for (const raw of (src || '').split('\n')) {
    if (/^\s*(```|~~~)/.test(raw)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    let l = raw
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/^\s*(>\s?)+/, '')
      .replace(/^\s*([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, '')
      .replace(/^\s*#{1,6}\s+/, '')
      .trim();
    if (!l || /^([-*_])(\s*\1){2,}$/.test(l) || /^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(l)) continue;
    l = l.replace(/^(\d+)([.)])(\s)/, '$1\\$2$3');
    out.push(l);
    if (out.join(' ').length > 400) break;
  }
  return out.join(' ');
}

/** The first picture of a description that we host, for the thumbnail on a closed card. */
export function firstImage(src: string): string | null {
  const re = /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src || ''))) if (isOwnImage(m[1])) return m[1];
  return null;
}
