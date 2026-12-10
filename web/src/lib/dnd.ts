// Pointer-based drag and drop for subject cards.
// Mouse/pen: drag starts after a small move, from anywhere but the text (which stays selectable). Touch: after a ~350 ms press without moving; moving
// earlier lets the page scroll as usual. Drop targets carry data-drop="board:<b>" | "card:<id>" | "tab:<b>".
import type { Board } from '../types';
import { play } from '../sound';

export type DropTarget =
  | { kind: 'board'; board: Board }
  | { kind: 'card'; id: string }
  | { kind: 'tab'; board: Board }
  | { kind: 'done'; board: Board };

interface Handler {
  canDrop(id: string, t: DropTarget): boolean;
  onDrop(id: string, t: DropTarget): void;
  onDragChange?(id: string | null): void;
  onTargetChange?(t: DropTarget | null): void;
}

let handler: Handler | null = null;
export function setDropHandler(h: Handler | null) {
  handler = h;
}

interface Press {
  id: string;
  el: HTMLElement;
  pointerId: number;
  type: string;
  x0: number;
  y0: number;
  x: number;
  y: number;
  timer?: number;
  dragging: boolean;
  ghost?: HTMLElement;
  card?: HTMLElement;
  home?: DOMRect;
  dx: number;
  dy: number;
  targetEl: HTMLElement | null;
  target: DropTarget | null;
  raf?: number;
}

let press: Press | null = null;

const NO_DRAG = 'button, a, input, textarea, select, label, [contenteditable], .cm-editor, .q-pop, [data-nodrag]';
// With a mouse, text is for selecting: a press on the words themselves never picks the card up.
const TEXT = '.q-card__title, .md, .q-card__outcome-text';
function onText(e: PointerEvent, t: Element, card: HTMLElement): boolean {
  // a description is text all over: a selection may start in its margins or between its lines
  if (t.closest(TEXT) && !t.closest('.q-card__title')) return true;
  // a title: its lines, plus some room before the first letter and after the last one, where a
  // selection naturally starts (that room may belong to the card, not to the title itself)
  const title = card.querySelector(':scope > .q-card__title');
  if (!title) return false;
  const range = document.createRange();
  range.selectNodeContents(title);
  for (const r of Array.from(range.getClientRects())) {
    if (e.clientX >= r.left - 20 && e.clientX <= r.right + 20 && e.clientY >= r.top - 4 && e.clientY <= r.bottom + 4) return true;
  }
  return false;
}

const MOUSE_SLOP = 6;
const TOUCH_SLOP = 9;
const LONG_PRESS = 350;

export function isDragging() {
  return !!press?.dragging;
}

export function pressStart(e: PointerEvent, id: string, el: HTMLElement) {
  if (press || !handler) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const t = e.target as Element | null;
  if (t && t.closest(NO_DRAG)) return;
  if (t && e.pointerType !== 'touch' && t.closest('.q-card') === el && onText(e, t, el)) return;
  // a press on a sub-subject belongs to the sub-subject, not to its parent
  if (t && t.closest('.q-card') !== el) return;
  press = {
    id,
    el,
    pointerId: e.pointerId,
    type: e.pointerType || 'mouse',
    x0: e.clientX,
    y0: e.clientY,
    x: e.clientX,
    y: e.clientY,
    dragging: false,
    dx: 0,
    dy: 0,
    targetEl: null,
    target: null,
  };
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onCancel, true);
  if (press.type === 'touch') {
    press.timer = window.setTimeout(begin, LONG_PRESS);
  }
}

function begin() {
  const p = press;
  if (!p || p.dragging) return;
  if (!p.el.isConnected) return cleanup();
  p.dragging = true;
  const r = p.el.getBoundingClientRect();
  p.home = r;
  // On a phone the card in the hand is smaller, so the tabs it can be dropped on stay in view.
  const narrow = window.innerWidth < 760;
  const scale = narrow ? 0.62 : 1;
  p.dx = (p.x0 - r.left) * scale;
  p.dy = Math.min(p.y0 - r.top, narrow ? 22 : 40);
  const card = p.el.cloneNode(true) as HTMLElement;
  card.className = 'q-card q-card--dragging' + (p.el.classList.contains('q-card--child') ? ' q-card--child' : '');
  card.removeAttribute('data-drop');
  card.querySelectorAll('[data-drop]').forEach((n) => n.removeAttribute('data-drop'));
  card.querySelectorAll('.q-pop, .q-card__nest-hint').forEach((n) => n.remove());
  if (narrow) card.querySelectorAll('.q-card__body, .q-card__children').forEach((n) => n.remove());
  const g = document.createElement('div');
  g.className = 'q-drag';
  g.style.width = r.width * scale + 'px';
  g.style.transform = `translate3d(${p.x - p.dx}px, ${p.y - p.dy}px, 0)`;
  g.appendChild(card);
  document.body.appendChild(g);
  p.ghost = g;
  p.card = card;
  document.documentElement.classList.add('q-dragging');
  try {
    window.getSelection()?.removeAllRanges();
  } catch {
    /* ignore */
  }
  if (p.type === 'touch' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(8);
    } catch {
      /* ignore */
    }
  }
  play('pick');
  handler?.onDragChange?.(p.id);
  hitTest();
  p.raf = requestAnimationFrame(autoScroll);
}

function onMove(e: PointerEvent) {
  const p = press;
  if (!p || e.pointerId !== p.pointerId) return;
  p.x = e.clientX;
  p.y = e.clientY;
  const dist = Math.hypot(p.x - p.x0, p.y - p.y0);
  if (!p.dragging) {
    if (p.type === 'touch') {
      if (dist > TOUCH_SLOP) cleanup();
    } else if (dist > MOUSE_SLOP) {
      begin();
    }
    return;
  }
  e.preventDefault();
  if (p.ghost) p.ghost.style.transform = `translate3d(${p.x - p.dx}px, ${p.y - p.dy}px, 0)`;
  hitTest();
}

function parseTarget(v: string): DropTarget | null {
  const i = v.indexOf(':');
  const kind = v.slice(0, i);
  const rest = v.slice(i + 1);
  if (kind === 'board' || kind === 'tab' || kind === 'done') return { kind, board: rest as Board };
  if (kind === 'card') return { kind, id: rest };
  return null;
}

function hitTest() {
  const p = press;
  if (!p || !handler) return;
  const under = document.elementFromPoint(p.x, p.y) as HTMLElement | null;
  let el = under ? (under.closest('[data-drop]') as HTMLElement | null) : null;
  let target: DropTarget | null = null;
  while (el) {
    const tgt = parseTarget(el.getAttribute('data-drop') || '');
    if (tgt && handler.canDrop(p.id, tgt)) {
      target = tgt;
      break;
    }
    el = el.parentElement ? (el.parentElement.closest('[data-drop]') as HTMLElement | null) : null;
  }
  const changed = el !== p.targetEl;
  p.targetEl = el;
  p.target = target;
  if (changed) {
    handler.onTargetChange?.(target);
  }
}

function scrollParent(el: Element | null): HTMLElement | null {
  const s = el ? (el.closest('[data-scroll]') as HTMLElement | null) : null;
  return s;
}

function autoScroll() {
  const p = press;
  if (!p || !p.dragging) return;
  const under = document.elementFromPoint(p.x, p.y);
  const box = scrollParent(under) || scrollParent(p.el);
  const edge = 56;
  const speed = (d: number) => Math.ceil(((edge - d) / edge) * 14);
  if (box && box.scrollHeight > box.clientHeight) {
    const r = box.getBoundingClientRect();
    if (p.y < r.top + edge) box.scrollTop -= speed(Math.max(0, p.y - r.top));
    else if (p.y > r.bottom - edge) box.scrollTop += speed(Math.max(0, r.bottom - p.y));
  } else {
    const h = window.innerHeight;
    if (p.y < edge) window.scrollBy(0, -speed(p.y));
    else if (p.y > h - edge) window.scrollBy(0, speed(h - p.y));
  }
  hitTest();
  p.raf = requestAnimationFrame(autoScroll);
}

function swallowClick(e: Event) {
  e.stopPropagation();
  e.preventDefault();
}

function onUp(e: PointerEvent) {
  const p = press;
  if (!p || e.pointerId !== p.pointerId) return;
  if (p.dragging) {
    hitTest();
    const { id, target } = p;
    // the click that follows the release must not toggle the card
    window.addEventListener('click', swallowClick, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallowClick, true), 50);
    if (!target && p.ghost && p.home) {
      // dropped nowhere: the card goes back to where it came from
      const g = p.ghost;
      p.ghost = undefined;
      g.style.transition = 'transform 200ms ease';
      g.style.transform = `translate3d(${p.home.left}px, ${p.home.top}px, 0)`;
      setTimeout(() => g.remove(), 210);
      cleanup();
      return;
    }
    cleanup();
    if (target && handler) handler.onDrop(id, target);
    return;
  }
  cleanup();
}

function onCancel(e: PointerEvent) {
  if (!press || e.pointerId !== press.pointerId) return;
  cleanup();
}

function cleanup() {
  const p = press;
  press = null;
  window.removeEventListener('pointermove', onMove, true);
  window.removeEventListener('pointerup', onUp, true);
  window.removeEventListener('pointercancel', onCancel, true);
  if (!p) return;
  clearTimeout(p.timer);
  if (p.raf) cancelAnimationFrame(p.raf);
  p.ghost?.remove();
  document.documentElement.classList.remove('q-dragging');
  if (p.dragging) {
    handler?.onTargetChange?.(null);
    handler?.onDragChange?.(null);
  }
}

// While dragging with a finger the page must not scroll; the long-press must not open the system menu.
document.addEventListener(
  'touchmove',
  (e) => {
    if (press?.dragging) e.preventDefault();
  },
  { passive: false },
);
document.addEventListener(
  'contextmenu',
  (e) => {
    if (press && press.type !== 'mouse') e.preventDefault();
  },
  true,
);
window.addEventListener('blur', () => cleanup());
