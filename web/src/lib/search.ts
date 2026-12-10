import type { Subject } from '../types';

const fold = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '');
const wordsOf = (s: string) => s.match(/[\p{L}\p{N}]+/gu) || [];

/** Letters apart, up to `max` (else max + 1). */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

function wordScore(token: string, text: string, words: string[], inTitle: boolean): number {
  const k = inTitle ? 1 : 0.6;
  if (!text) return 0;
  if (words.some((w) => w === token)) return k;
  if (words.some((w) => w.startsWith(token))) return 0.9 * k;
  if (text.includes(token)) return 0.75 * k;
  if (token.length >= 4) {
    const max = token.length >= 7 ? 2 : 1;
    if (words.some((w) => distance(token, w.slice(0, token.length + 1), max) <= max)) return 0.5 * k;
  }
  return 0;
}

/** How well each subject's own words match what was typed: 0 (not at all) to about 1.2. */
export function wordMatches(subjects: Subject[], query: string): Map<string, number> {
  const q = fold(query).trim();
  const out = new Map<string, number>();
  if (!q) return out;
  // Chinese has no spaces: the whole phrase is one thing to look for
  const tokens = /\s/.test(q) ? q.split(/\s+/) : [q];
  for (const s of subjects) {
    const title = fold(s.title + ' ' + (s.tr?.title || ''));
    const body = fold([s.description, s.tr?.description, s.conclusion, s.tr?.conclusion].filter(Boolean).join(' '));
    const tw = wordsOf(title);
    const bw = wordsOf(body);
    let sum = 0;
    let hits = 0;
    for (const tok of tokens) {
      const sc = Math.max(wordScore(tok, title, tw, true), wordScore(tok, body, bw, false));
      if (sc > 0) hits++;
      sum += sc;
    }
    if (!hits) continue;
    let score = (sum / tokens.length) * (hits === tokens.length ? 1 : 0.6);
    if (tokens.length > 1 && title.includes(q)) score += 0.2;
    out.set(s.id, score);
  }
  return out;
}

/** Subjects for a search, closest first: their own words, plus the server's sense of meaning. */
export function searchOrder(subjects: Subject[], query: string, meaning: Map<string, number>): Subject[] {
  const words = wordMatches(subjects, query);
  return subjects
    .map((s) => [s, (words.get(s.id) || 0) + 0.8 * (meaning.get(s.id) || 0)] as const)
    .filter(([s, sc]) => sc > 0 && !s.id.startsWith('tmp_'))
    .sort((a, b) => b[1] - a[1] || b[0].updatedAt - a[0].updatedAt)
    .map(([s]) => s);
}
