// Translation between English and Simplified Chinese (zh-CN).
//
// Texts are Markdown. They are translated line by line: block markers at the
// start of a line (#, -, 1., >, - [ ]) stay as they are, fenced code is left
// alone, and code spans, URLs, link and image targets and @mentions are swapped
// for placeholders the providers leave in place (⟦0⟧), then put back. Each line
// is cached by a hash of its text, so unchanged lines are never sent again.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const DEEPL_URL = 'https://api.deepl.com/v2/translate';
const DEEPL_FREE_URL = 'https://api-free.deepl.com/v2/translate';
const GOOGLE_URL = 'https://translation.googleapis.com/language/translate/v2';
const GOOGLE_FREE_URL = 'https://clients5.google.com/translate_a/t';

export const otherLang = (l) => (l === 'zh' ? 'en' : 'zh');

// ---- providers --------------------------------------------------------------

async function send(name, url, init) {
  let resp;
  // A name lookup or connection that fails is tried again at once: these are usually momentary.
  for (let attempt = 0; ; attempt++) {
    try {
      resp = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
      break;
    } catch (e) {
      const code = e.cause?.code || e.name || 'request failed';
      if (attempt >= 4 || code === 'TimeoutError') throw new Error(`${name}: ${code}`); // never the URL: it may hold a key
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
  }
  if (resp.status !== 200) throw new Error(`${name}: status ${resp.status}`);
  const ct = resp.headers.get('content-type') || '';
  if (!ct.includes('json')) throw new Error(`${name}: answer isn't JSON (${ct.slice(0, 60)})`);
  try {
    return await resp.json();
  } catch {
    throw new Error(`${name}: unreadable answer`);
  }
}

const decodeEntities = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const providers = {
  'google-free': async (texts, from, to) => {
    const code = { zh: 'zh-CN', en: 'en' };
    const q = new URLSearchParams({ client: 'dict-chrome-ex', sl: code[from], tl: code[to] });
    const body = new URLSearchParams();
    for (const t of texts) body.append('q', t);
    const out = await send('google-free', `${GOOGLE_FREE_URL}?${q}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': BROWSER_UA },
      body: body.toString(),
    });
    if (!Array.isArray(out) || out.some((s) => typeof s !== 'string')) throw new Error('google-free: unexpected answer');
    return out;
  },
  deepl: async (texts, from, to, key) => {
    const url = key.endsWith(':fx') ? DEEPL_FREE_URL : DEEPL_URL;
    const out = await send('deepl', url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `DeepL-Auth-Key ${key}` },
      body: JSON.stringify({ text: texts, source_lang: { zh: 'ZH', en: 'EN' }[from], target_lang: { zh: 'ZH-HANS', en: 'EN-US' }[to] }),
    });
    return (out.translations || []).map((t) => String(t.text ?? ''));
  },
  google: async (texts, from, to, key) => {
    const out = await send('google', `${GOOGLE_URL}?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: texts, source: { zh: 'zh-CN', en: 'en' }[from], target: { zh: 'zh-CN', en: 'en' }[to], format: 'text' }),
    });
    return (out.data?.translations || []).map((t) => decodeEntities(String(t.translatedText ?? '')));
  },
};

/** Returns { name, translate(texts, from, to) } or { name, translate: null } when off. */
export function translatorFromEnv(env = process.env) {
  const p = env.APP_TRANSLATE || 'google-free';
  const key = env.APP_TRANSLATE_KEY || '';
  if (p === 'off') return { name: 'off', translate: null };
  if (!providers[p]) return { name: `off (APP_TRANSLATE="${p}" isn't google-free, deepl, google or off)`, translate: null };
  if (p !== 'google-free' && !key) return { name: 'off (APP_TRANSLATE_KEY is empty)', translate: null };

  // Leave the provider alone for 5 minutes after 3 failures in a row.
  let fails = 0;
  let until = 0;
  const translate = async (texts, from, to) => {
    if (Date.now() < until) throw Object.assign(new Error('paused'), { paused: true });
    try {
      const out = await providers[p](texts, from, to, key);
      if (out.length !== texts.length) throw new Error(`${p}: ${out.length} translations for ${texts.length} texts`);
      fails = 0;
      return out;
    } catch (e) {
      if (++fails >= 3) {
        fails = 0;
        until = Date.now() + 5 * 60 * 1000;
        console.log(`translate: ${p} failed 3 times in a row, pausing it for 5 minutes`);
      }
      throw e;
    }
  };
  return { name: p, translate };
}

// ---- cache ------------------------------------------------------------------

const MAX_CACHED = 20000;

export class TrCache {
  constructor(dir) {
    this.path = join(dir, 'translations.json');
    this.m = new Map();
    this.timer = null;
    try {
      for (const [k, v] of JSON.parse(readFileSync(this.path, 'utf8'))) this.m.set(k, v);
    } catch (e) {
      if (e.code !== 'ENOENT') console.log(`translation cache unreadable, starting empty: ${e.message}`);
    }
  }
  static key(from, to, text) {
    return createHash('sha256').update(`${from}>${to}\0${text}`).digest('base64url').slice(0, 32);
  }
  get(from, to, text) {
    const k = TrCache.key(from, to, text);
    const v = this.m.get(k);
    if (v === undefined) return undefined;
    this.m.delete(k); // move to the end: most recently used
    this.m.set(k, v);
    return v;
  }
  put(from, to, text, tr) {
    const k = TrCache.key(from, to, text);
    this.m.delete(k);
    this.m.set(k, tr);
    if (this.m.size > MAX_CACHED) {
      let drop = this.m.size - Math.floor(MAX_CACHED * 0.9);
      for (const key of this.m.keys()) { if (drop-- <= 0) break; this.m.delete(key); }
    }
    if (!this.timer) this.timer = setTimeout(() => this.flush(), 5000);
  }
  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    try {
      const tmp = `${this.path}.tmp`;
      writeFileSync(tmp, JSON.stringify([...this.m]));
      renameSync(tmp, this.path);
    } catch (e) {
      console.log(`translation cache: ${e.message}`);
    }
  }
}

// ---- Markdown protection --------------------------------------------------------

const FENCE_RE = /^\s{0,3}(```|~~~)/;
const PREFIX_RE = /^(\s*(?:>\s?)*\s*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d{1,9}[.)]\s+(?:\[[ xX]\]\s+)?)?)/;
const BASE_PROTECT = [
  /(`+)(?:(?!\1)[^])+?\1/.source,          // code span
  /!\[[^\]\n]*\]\([^)\n]*\)/.source,        // image, whole
  /\]\([^)\n]*\)/.source,                   // link target
  /<[a-z][a-z0-9+.-]*:[^>\s]+>/.source,     // autolink
  /\b(?:https?|ftp):\/\/[^\s<>]+[^\s<>.,;:!?。，；：！？）)]/.source, // bare URL
  /\bwww\.[^\s<>]+[^\s<>.,;:!?。，；：！？）)]/.source,
  /\S+@[a-z0-9.-]+\.[a-z]{2,}/.source,      // e-mail address (before @mentions)
];

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function protectRegex(names) {
  const parts = [...BASE_PROTECT];
  const sorted = [...names].filter(Boolean).sort((a, b) => b.length - a.length);
  if (sorted.length) parts.push(`@(?:${sorted.map(escRe).join('|')})(?![\\p{L}\\p{N}])`);
  parts.push(/@[\p{L}\p{N}_.-]+/u.source);
  return new RegExp(parts.join('|'), 'giu');
}

const PH = (i) => `⟦${i}⟧`;
const PH_RE = /[⟦[]\s*(\d+)\s*[⟧\]]/g;

function needsSending(content, from) {
  const plain = content.replace(/⟦\d+⟧/g, ' ');
  return from === 'zh' ? /\p{Script=Han}/u.test(plain) : /\p{Script=Latin}/u.test(plain);
}

/**
 * Split a Markdown text into lines; each line is either kept as is or has a
 * segment to translate. Returns { lines, segments }.
 */
export function prepare(text, from, names) {
  const re = protectRegex(names);
  const lines = [];
  const segments = [];
  let inFence = null;
  for (const raw of text.split('\n')) {
    const cr = raw.endsWith('\r') ? '\r' : '';
    const line = cr ? raw.slice(0, -1) : raw;
    const fence = line.match(FENCE_RE);
    if (inFence) {
      if (fence && fence[1] === inFence) inFence = null;
      lines.push({ raw });
      continue;
    }
    if (fence) { inFence = fence[1]; lines.push({ raw }); continue; }
    const prefix = line.match(PREFIX_RE)[1];
    const rest = line.slice(prefix.length);
    const trail = rest.match(/\s*$/)[0];
    const body = rest.slice(0, rest.length - trail.length);
    const tokens = [];
    const content = body.replace(re, (m) => { tokens.push(m); return PH(tokens.length - 1); });
    if (!needsSending(content, from)) { lines.push({ raw }); continue; }
    lines.push({ raw, prefix, trail: trail + cr, tokens, seg: segments.length });
    segments.push(content);
  }
  return { lines, segments };
}

/** Put the translated segments back into their lines. */
export function restore(prep, translated) {
  return prep.lines.map((l) => {
    if (l.seg === undefined) return l.raw;
    let t = translated[l.seg];
    if (typeof t !== 'string' || !t.trim()) return l.raw;
    t = t.replace(/\r?\n/g, ' ').trim();
    const seen = new Set();
    t = t.replace(PH_RE, (m, n) => {
      const i = Number(n);
      if (i >= l.tokens.length || seen.has(i)) return m;
      seen.add(i);
      return l.tokens[i];
    });
    if (seen.size !== l.tokens.length) return l.raw; // a placeholder was lost: keep the line as written
    return l.prefix + t + l.trail;
  }).join('\n');
}

/**
 * Translate several Markdown texts from one language to the other, using the
 * cache, in as few requests as possible. Returns the translated texts.
 */
export async function translateTexts(texts, from, to, names, translate, cache) {
  const preps = texts.map((t) => prepare(t, from, names));
  const results = preps.map((p) => new Array(p.segments.length));
  const ask = []; // [prepIndex, segIndex, text]
  const asked = new Map();
  preps.forEach((p, i) => p.segments.forEach((s, j) => {
    const hit = cache.get(from, to, s);
    if (hit !== undefined) results[i][j] = hit;
    else ask.push([i, j, s]);
  }));
  // one request per batch of ≤ 50 lines / 6000 chars; the same line asked once
  let batch = [];
  let size = 0;
  const flush = async () => {
    if (!batch.length) return;
    const uniq = [...new Set(batch.map((b) => b[2]))];
    const out = await translate(uniq, from, to);
    uniq.forEach((s, k) => {
      const t = (out[k] || '').trim();
      if (!t) throw new Error('empty translation');
      cache.put(from, to, s, t);
      asked.set(s, t);
    });
    for (const [i, j, s] of batch) results[i][j] = asked.get(s);
    batch = [];
    size = 0;
  };
  for (const a of ask) {
    if (batch.length >= 50 || size + a[2].length > 6000) await flush();
    batch.push(a);
    size += a[2].length;
  }
  await flush();
  return preps.map((p, i) => restore(p, results[i]));
}

/** Translate from the cache only; undefined when any line isn't cached. */
export function translateFromCache(texts, from, to, names, cache) {
  const out = [];
  for (const t of texts) {
    const p = prepare(t, from, names);
    const tr = [];
    for (const s of p.segments) {
      const hit = cache.get(from, to, s);
      if (hit === undefined) return undefined;
      tr.push(hit);
    }
    out.push(restore(p, tr));
  }
  return out;
}
