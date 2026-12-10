// Where a click landed in rendered text, and the matching place in the text it was rendered from.

/** The text of `box` before the point (x, y), and a little after it; null when the point is not on its text. */
export function textAround(box: Element, x: number, y: number): { before: string; after: string } | null {
  const doc = document as any;
  let node: Node | null = null;
  let offset = 0;
  if (doc.caretPositionFromPoint) {
    const p = doc.caretPositionFromPoint(x, y);
    if (p) [node, offset] = [p.offsetNode, p.offset];
  } else if (doc.caretRangeFromPoint) {
    const r = doc.caretRangeFromPoint(x, y);
    if (r) [node, offset] = [r.startContainer, r.startOffset];
  }
  if (!node || !box.contains(node)) return null;
  try {
    const a = document.createRange();
    a.selectNodeContents(box);
    a.setEnd(node, offset);
    const b = document.createRange();
    b.selectNodeContents(box);
    b.setStart(node, offset);
    return { before: a.toString(), after: b.toString().slice(0, 40) };
  } catch {
    return null;
  }
}

/**
 * The place in `source` (Markdown) that shows as the end of `before` once rendered. Rendered and
 * written text differ (marks, links), so this looks for the words just before the click, and
 * among several matches takes the one nearest to where the click was in the whole.
 */
export function sourceOffset(source: string, before: string, after: string, renderedLength: number): number {
  if (!before.trim()) {
    const lead = source.length - source.trimStart().length;
    return lead;
  }
  const guess = renderedLength > 0 ? (before.length / renderedLength) * source.length : source.length;
  const tail = before.replace(/\s+$/, '');
  const trailing = before.length - tail.length;
  for (let n = Math.min(24, tail.length); n >= 1; n--) {
    const needle = tail.slice(-n);
    let best = -1;
    for (let i = source.indexOf(needle); i !== -1; i = source.indexOf(needle, i + 1)) {
      const end = i + n;
      if (best === -1 || Math.abs(end - guess) < Math.abs(best - guess)) best = end;
    }
    if (best !== -1) {
      // a space typed just before the click belongs before the caret too
      let pos = best;
      if (trailing) {
        // ...and so do the marks that close just before that space (**bold** word)
        let p = pos;
        while (p < source.length && '*_~`'.includes(source[p])) p++;
        if (source[p] === ' ') pos = p;
        for (let k = 0; k < trailing && source[pos] === ' '; k++) pos++;
      }
      void after;
      return pos;
    }
  }
  return source.length;
}

/** Where a click in a shown title falls in the title as written: names are shown without their @. */
export function titleOffset(source: string, before: string, after: string): number {
  if (!after) return source.length;
  let i = 0;
  let j = 0;
  while (j < before.length && i < source.length) {
    if (source[i] === before[j]) {
      i++;
      j++;
    } else if (source[i] === '@') i++;
    else return Math.min(before.length, source.length);
  }
  return i;
}
