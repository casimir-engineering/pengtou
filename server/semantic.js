// Meaning of a short English text as a vector: the mean of its words' vectors (model/README.md).
// Plain Node, no dependency; the table is read once, the first time a search needs it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DIM = 256;
let table = null; // { ids: Map<word, row>, vec: Int8Array, scale: Float32Array }

function load() {
  if (table) return table;
  const dir = fileURLToPath(new URL('./model/', import.meta.url));
  const words = readFileSync(dir + 'words.txt', 'utf8').split('\n');
  const buf = readFileSync(dir + 'vectors.i8');
  const n = words.length;
  if (buf.length !== n * DIM + n * 4) throw new Error('semantic: model files do not match');
  const vec = new Int8Array(buf.buffer, buf.byteOffset, n * DIM);
  const scale = new Float32Array(n);
  for (let i = 0; i < n; i++) scale[i] = buf.readFloatLE(n * DIM + i * 4);
  const ids = new Map();
  words.forEach((w, i) => ids.set(w, i));
  table = { ids, vec, scale };
  return table;
}


/** Lower-case words and signs, each cut into the pieces the table knows. */
function pieces(text, ids) {
  const clean = text.toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '');
  const words = clean.match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) || [];
  const out = [];
  for (const w of words.slice(0, 400)) {
    if (w.length > 100) continue;
    let start = 0;
    const found = [];
    while (start < w.length) {
      let end = w.length;
      let hit = -1;
      while (end > start) {
        const id = ids.get((start ? '##' : '') + w.slice(start, end));
        if (id !== undefined) { hit = id; break; }
        end--;
      }
      if (hit < 0) { found.length = 0; break; }
      found.push(hit);
      start = end;
    }
    for (const id of found) out.push(id);
  }
  return out;
}

/** Unit vector for a text, or null when no word of it is known. */
export function embed(text) {
  const { ids, vec, scale } = load();
  const rows = pieces(String(text || ''), ids).filter((id) => id > 4);
  if (!rows.length) return null;
  const v = new Float32Array(DIM);
  for (const r of rows) {
    const s = scale[r];
    const o = r * DIM;
    for (let i = 0; i < DIM; i++) v[i] += vec[o + i] * s;
  }
  let norm = 0;
  for (let i = 0; i < DIM; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < DIM; i++) v[i] /= norm;
  return v;
}

export function cosine(a, b) {
  if (!a || !b) return 0;
  let s = 0;
  for (let i = 0; i < DIM; i++) s += a[i] * b[i];
  return s;
}

// ---- ranking a list's subjects against a query ----------------------------------------------

const seen = new Map(); // "key:id" -> { stamp, title, words, body }
const MAX_SEEN = 20000;

function vectorsFor(key, s) {
  const en = s.lang === 'zh' && s.tr ? s.tr : s;
  const title = en.title || s.title || '';
  const body = [en.description || '', en.conclusion || ''].join('\n').slice(0, 1500);
  const stamp = title + '\u0000' + body;
  const id = key + ':' + s.id;
  const hit = seen.get(id);
  if (hit && hit.stamp === stamp) return hit;
  const words = (title.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).slice(0, 30).map(embed).filter(Boolean);
  const v = { stamp, title: embed(title), words, body: body.trim() ? embed(body) : null };
  if (seen.size > MAX_SEEN) seen.clear();
  seen.set(id, v);
  return v;
}

/** [{ id, score }] for the subjects whose meaning is near the query (English), closest first. */
export function rank(key, subjects, query) {
  const q = embed(query);
  if (!q) return [];
  const out = [];
  for (const s of subjects) {
    const v = vectorsFor(key, s);
    let word = 0;
    for (const w of v.words) word = Math.max(word, cosine(q, w));
    const score = Math.max(cosine(q, v.title), 0.9 * cosine(q, v.body), 0.8 * word);
    if (score >= 0.22) out.push({ id: s.id, score: Math.round(score * 1000) / 1000 });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 30);
}
