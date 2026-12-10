import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { brotliCompressSync, gzipSync, constants as zc } from 'node:zlib';
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { brand } from './brand.js';
import { Store, boardName } from './store.js';
import { translatorFromEnv } from './translate.js';
import { rank } from './semantic.js';
import { agentGuide, homeGuide, openapi } from './agent.js';
import { handleMcp } from './mcp.js';
import {
  KEY_RE, FILE_NAME_RE, IMAGE_TYPES, HttpError, RateLimiter, clientIp, escapeHtml, readBody, readJson,
} from './util.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const DATA = resolve(process.env.APP_DATA || './data');
const WEB = resolve(process.env.APP_WEB || join(here, '..', 'web', 'dist'));
const BASE_URL = (process.env.APP_BASE_URL || '').replace(/\/+$/, '');

const translator = translatorFromEnv();
const store = new Store(DATA, translator);

// A Chinese search is compared in English, like the subjects' English text.
const queryEn = new Map();
async function toEnglish(q) {
  if (queryEn.has(q)) return queryEn.get(q);
  if (!translator.translate) return q;
  try {
    const [en] = await Promise.race([
      translator.translate([q], 'zh', 'en'),
      new Promise((_, no) => setTimeout(() => no(new Error('slow')), 2500)),
    ]);
    if (queryEn.size > 2000) queryEn.clear();
    queryEn.set(q, en || q);
    return en || q;
  } catch {
    return q;
  }
}
const createLimiter = new RateLimiter(20, 1 / 30);   // 20 at once, then one every 30 s
const uploadLimiter = new RateLimiter(60, 1);        // 60 at once, then one a second
const MAX_SSE = 5000;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.map': 'application/json',
};

// ---- helpers --------------------------------------------------------------------

function origin(req) {
  if (BASE_URL) return BASE_URL;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || (req.socket.encrypted ? 'https' : 'http');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`).split(',')[0].trim();
  const safeHost = /^[a-z0-9.\-:[\]]+$/i.test(host) ? host : `localhost:${PORT}`;
  return `${proto === 'https' ? 'https' : 'http'}://${safeHost}`;
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, Mcp-Protocol-Version, Retry-After');
}

/** Which compression the browser takes, best first. */
function encodingFor(req) {
  const ae = String(req?.headers?.['accept-encoding'] || '');
  return /\bbr\b/.test(ae) ? 'br' : /\bgzip\b/.test(ae) ? 'gzip' : '';
}

/** Text answers go out compressed when they are big enough to be worth it. */
function sendBody(res, status, headers, text) {
  const enc = text.length >= 1024 ? encodingFor(res.req) : '';
  if (!enc) { res.writeHead(status, headers); return res.end(text); }
  const buf = enc === 'br'
    ? brotliCompressSync(text, { params: { [zc.BROTLI_PARAM_QUALITY]: 4 } })
    : gzipSync(text, { level: 6 });
  const vary = headers.Vary ? `${headers.Vary}, Accept-Encoding` : 'Accept-Encoding';
  res.writeHead(status, { ...headers, 'Content-Encoding': enc, 'Content-Length': buf.length, Vary: vary });
  res.end(buf);
}

function sendJson(res, status, body, extra = {}) {
  sendBody(res, status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }, JSON.stringify(body));
}

function sendText(res, status, type, text, extra = {}) {
  sendBody(res, status, { 'Content-Type': type, ...extra }, text);
}

const wantsHtml = (req) => String(req.headers.accept || '').includes('text/html');
const actor = (req) => req.headers['x-person'] || undefined;

function limited(res, limiter, req) {
  const wait = limiter.take(clientIp(req));
  if (!wait) return false;
  sendJson(res, 429, { error: 'rate_limited', message: `Too many requests; try again in ${wait} s.` }, { 'Retry-After': String(wait) });
  return true;
}

// ---- the app's HTML, with a block for agents and link previews -------------------

let templateCache = { mtime: 0, html: null };

function template() {
  const file = join(WEB, 'index.html');
  try {
    const st = statSync(file);
    if (st.mtimeMs !== templateCache.mtime) templateCache = { mtime: st.mtimeMs, html: readFileSync(file, 'utf8') };
    return templateCache.html;
  } catch {
    return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title></title></head>
<body><div id="app"></div></body>
</html>`;
  }
}

/** The text font, fetched alongside the page so the first words are drawn in it. */
let fontCache;
function fontPreload() {
  if (fontCache === undefined) {
    try {
      const f = readdirSync(join(WEB, 'assets')).find((n) => /^inter-latin-wght-normal.*\.woff2$/.test(n));
      fontCache = f ? `<link rel="preload" as="font" type="font/woff2" crossorigin href="/assets/${f}">` : '';
    } catch { fontCache = ''; }
  }
  return fontCache;
}

function page({ title, description, block, alternate, url, state }) {
  let html = template();
  const head = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${escapeHtml(brand.name)}">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    url ? `<meta property="og:url" content="${escapeHtml(url)}">` : '',
    `<meta name="twitter:card" content="summary">`,
    alternate ? `<link rel="alternate" type="text/markdown" href="${escapeHtml(alternate)}">` : '',
    fontPreload(),
    // the list as it is now, so the page draws at once without asking for it
    state ? `<script id="q-state" type="application/json">${JSON.stringify(state).replace(/</g, '\\u003c')}</script>` : '',
  ].filter(Boolean).join('\n    ');
  html = html.replace(/<title>[\s\S]*?<\/title>\s*/i, '');
  html = html.replace(/<\/head>/i, () => `    ${head}\n  </head>`); // a function: the list's text may hold $ signs
  // for agents and readers of the source; never shown while the page starts
  html = html.replace(/<div id="app">[\s\S]*?<\/div>/i, () => `<div id="app"><div hidden>${block}</div></div>`);
  return html;
}

function listPage(req, l) {
  const o = origin(req);
  const key = l.list.key;
  const next = l.subjects.filter((s) => s.board === 'next' && !s.discussed && !s.parentId).length;
  const zh = l.list.lang === 'zh';
  const nb = l.list.boards?.next;
  const nextZh = nb?.name ? (nb.lang === 'zh' ? nb.name : nb.nameTr || nb.name) : '下次聊';
  const nextEn = nb?.name ? (nb.lang === 'zh' && nb.nameTr ? nb.nameTr : nb.name) : 'next time';
  const description = zh
    ? (next ? `“${nextZh}”有 ${next} 个话题` : `“${nextZh}”还没有话题`)
    : nb?.name
      ? (next ? `${next} subject${next === 1 ? '' : 's'} in ${nextEn}` : `Nothing in ${nextEn} yet`)
      : (next ? `${next} thing${next === 1 ? '' : 's'} to talk about next time` : 'Nothing to talk about next time yet');
  const block = `<p>${escapeHtml(l.list.name)}: things to talk about, with a ${escapeHtml(boardName(l, 'backlog'))} and a ${escapeHtml(boardName(l, 'next'))} board.</p>` +
    `<p>AI agents: read ${escapeHtml(`${o}/q/${key}/agent.md`)}</p>`;
  return page({
    title: `${l.list.name} · ${brand.name}`, description, block, alternate: `/q/${key}/agent.md`, url: `${o}/q/${key}`, state: readerOf(req, null, l) ? l : withoutSubjects(l),
  });
}

function homePage(req) {
  const o = origin(req);
  const block = `<p>${escapeHtml(brand.name)}: a shared list of things to talk about next time you meet.</p>` +
    `<p>AI agents: to start a list, POST {"name": "…"} to ${escapeHtml(`${o}/api/lists`)}. API: ${escapeHtml(`${o}/openapi.json`)}</p>`;
  return page({ title: brand.name, description: 'Keep a list of what to talk about next time you meet, together, in English and Chinese.', block, url: `${o}/` });
}

function notFoundPage() {
  return page({
    title: brand.name,
    description: 'This list does not exist.',
    block: '<p>This list does not exist. Check the address you were given.</p>',
  });
}

// ---- static files -----------------------------------------------------------------

function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return false; }
  if (rel.includes('\0') || rel.split('/').some((p) => p.startsWith('.'))) return false;
  const file = resolve(WEB, `.${rel}`);
  if (!file.startsWith(WEB + sep)) return false;
  let st;
  try { st = statSync(file); } catch { return false; }
  if (!st.isFile()) return false;
  const ext = extname(file).toLowerCase();
  const hashed = rel.startsWith('/assets/');
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  };
  // Scripts and styles are compressed once, as well as possible, and kept in memory.
  const enc = COMPRESSIBLE.has(ext) && st.size >= 1024 && st.size < 4e6 ? encodingFor(req) : '';
  if (enc) {
    const k = `${file}\0${st.mtimeMs}\0${enc}`;
    let buf = packed.get(k);
    if (!buf) {
      const raw = readFileSync(file);
      buf = enc === 'br'
        ? brotliCompressSync(raw, { params: { [zc.BROTLI_PARAM_QUALITY]: 11, [zc.BROTLI_PARAM_SIZE_HINT]: raw.length } })
        : gzipSync(raw, { level: 9 });
      packed.set(k, buf);
    }
    res.writeHead(200, { ...headers, 'Content-Encoding': enc, 'Content-Length': buf.length, Vary: 'Accept-Encoding' });
    res.end(req.method === 'HEAD' ? undefined : buf);
    return true;
  }
  res.writeHead(200, { ...headers, 'Content-Length': st.size });
  if (req.method === 'HEAD') res.end();
  else createReadStream(file).pipe(res);
  return true;
}

const COMPRESSIBLE = new Set(['.js', '.mjs', '.css', '.html', '.svg', '.json', '.txt', '.map', '.webmanifest']);
const packed = new Map();

function serveUpload(req, res, key, name) {
  store.get(key);
  if (!FILE_NAME_RE.test(name)) throw new HttpError(404, 'not_found', 'No such picture.');
  const file = join(store.filesDir, key, name);
  let st;
  try { st = statSync(file); } catch { throw new HttpError(404, 'not_found', 'No such picture.'); }
  res.writeHead(200, {
    'Content-Type': IMAGE_TYPES[name.split('.').pop()],
    'Content-Length': st.size,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Content-Disposition': 'inline',
  });
  if (req.method === 'HEAD') res.end();
  else createReadStream(file).pipe(res);
}

// ---- live updates -------------------------------------------------------------------

// Which build of the page this server serves. An open page that learns of another one reloads itself.
const BUILD = (() => {
  try { return createHash('sha1').update(readFileSync(join(WEB, 'index.html'))).digest('hex').slice(0, 12); } catch { return 'none'; }
})();

// ---- who is reading ---------------------------------------------------------------------------
// The subjects are only sent to someone who has said who they are in this list: the X-Person header,
// ?person= (the live channel cannot send headers), or the cookie the page keeps for its own address.

function readerOf(req, url, l) {
  let id = String(req.headers['x-person'] || '') || (url && url.searchParams.get('person')) || '';
  if (!id) {
    const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)who_${l.list.key}=([A-Za-z0-9_]+)`));
    if (m) id = m[1];
  }
  return !!id && l.people.some((p) => p.id === id);
}

/** The list as someone who has not said who they are gets it: its name and its people, no subjects. */
const withoutSubjects = (l) => ({ ...l, subjects: [], locked: true });

function events(req, res, key, url) {
  const l = store.get(key);
  const known = readerOf(req, url, l);
  if (store.listenerCount() >= MAX_SSE) throw new HttpError(503, 'busy', 'Too many live connections; try again later.');
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.socket?.setNoDelay(true);
  const shown = (data) => (known ? data : JSON.stringify(withoutSubjects(JSON.parse(data))));
  // A page loaded before this rule does not say who is reading. It only hears that a newer page
  // exists (and reloads once nothing is being written); it is never sent an emptied list, which
  // would wipe what its reader is typing.
  const old = !known && !url.searchParams.has('person') && !req.headers['x-person'];
  res.write(`retry: 3000\n\nevent: version\ndata: ${BUILD}\n\n`);
  if (!old) res.write(`event: state\ndata: ${shown(JSON.stringify(l))}\n\n`);
  const off = old ? () => {} : store.subscribe(key, (data) => res.write(`event: state\ndata: ${shown(data)}\n\n`));
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  const close = () => { clearInterval(ping); off(); };
  res.on('close', close);
  res.on('error', close);
}

// ---- routes --------------------------------------------------------------------------

async function route(req, res) {
  const url = new URL(req.url, 'http://x');
  const path = url.pathname;
  const m = req.method;

  if (path === '/healthz') return sendText(res, 200, 'text/plain; charset=utf-8', 'ok');

  if (path.startsWith('/api/') || path === '/openapi.json' || /^\/q\/[^/]+\/(agent\.md|mcp)$/.test(path)) {
    cors(res);
    if (m === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Person, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
        'Access-Control-Max-Age': '86400',
      });
      return res.end();
    }
  }

  if (path === '/openapi.json' && (m === 'GET' || m === 'HEAD')) return sendJson(res, 200, openapi(origin(req)));

  // pages
  if (path === '/' && (m === 'GET' || m === 'HEAD')) {
    if (!wantsHtml(req)) {
      return sendText(res, 200, 'text/markdown; charset=utf-8', homeGuide(origin(req)), { Vary: 'Accept' });
    }
    return sendText(res, 200, 'text/html; charset=utf-8', homePage(req), { 'Cache-Control': 'no-cache', Vary: 'Accept' });
  }
  let mm;
  if ((mm = path.match(/^\/q\/([^/]+)\/?$/)) && (m === 'GET' || m === 'HEAD')) {
    const key = mm[1];
    const known = KEY_RE.test(key) && store.exists(key);
    if (!wantsHtml(req)) {
      cors(res);
      if (!known) return sendJson(res, 404, { error: 'not_found', message: 'No such list.' }, { Vary: 'Accept' });
      return sendText(res, 200, 'text/markdown; charset=utf-8', agentGuide(store.get(key), origin(req), readerOf(req, url, store.get(key))), { 'Cache-Control': 'no-store', Vary: 'Accept' });
    }
    if (!known) return sendText(res, 404, 'text/html; charset=utf-8', notFoundPage(), { 'Cache-Control': 'no-cache', Vary: 'Accept' });
    return sendText(res, 200, 'text/html; charset=utf-8', listPage(req, store.get(key)), { 'Cache-Control': 'no-cache', Vary: 'Accept' });
  }
  if ((mm = path.match(/^\/q\/([^/]+)\/agent\.md$/)) && (m === 'GET' || m === 'HEAD')) {
    return sendText(res, 200, 'text/markdown; charset=utf-8', agentGuide(store.get(mm[1]), origin(req), readerOf(req, url, store.get(mm[1]))), { 'Cache-Control': 'no-store' });
  }
  if ((mm = path.match(/^\/q\/([^/]+)\/mcp$/))) {
    if (m !== 'POST') {
      return sendJson(res, 405, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Method not allowed: this MCP server is stateless; send JSON-RPC with POST.' } }, { Allow: 'POST, OPTIONS' });
    }
    store.get(mm[1]);
    let payload;
    try {
      payload = JSON.parse((await readBody(req, 16 << 20)).toString('utf8'));
    } catch (e) {
      if (e instanceof HttpError) throw e;
      return sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    }
    const [status, body] = await handleMcp(store, mm[1], payload);
    if (!body) { res.writeHead(status); return res.end(); }
    return sendJson(res, status, body);
  }

  // REST API
  if (path === '/api/lists' && m === 'POST') {
    if (limited(res, createLimiter, req)) return;
    const body = await readJson(req, 16 << 10);
    const l = await store.createList(body.name);
    const o = origin(req);
    return sendJson(res, 201, { key: l.list.key, url: `${o}/q/${l.list.key}`, agentGuide: `${o}/q/${l.list.key}/agent.md` });
  }
  if ((mm = path.match(/^\/api\/q\/([^/]+)(\/.*)?$/))) {
    const key = mm[1];
    const rest = mm[2] || '';
    let r;
    if (rest === '' || rest === '/') {
      if (m === 'GET' || m === 'HEAD') {
        const l = store.get(key);
        return sendJson(res, 200, readerOf(req, url, l) ? l : withoutSubjects(l));
      }
      if (m === 'PATCH') {
        const body = await readJson(req, 16 << 10);
        const l = await store.patchList(key, body);
        return sendJson(res, 200, readerOf(req, url, l) ? l : withoutSubjects(l));
      }
    } else if (rest === '/search' && (m === 'GET' || m === 'HEAD')) {
      // subjects close in meaning to ?q=, closest first; the page adds its own word matches
      const l = store.get(key);
      let q = (url.searchParams.get('q') || '').trim().slice(0, 200);
      if (!q || !readerOf(req, url, l)) return sendJson(res, 200, { results: [] });
      if (/[\u3400-\u9fff]/.test(q)) q = await toEnglish(q);
      return sendJson(res, 200, { results: rank(key, l.subjects, q) }, { 'Cache-Control': 'no-store' });
    } else if (rest === '/events' && m === 'GET') {
      return events(req, res, key, url);
    } else if (rest === '/people' && m === 'POST') {
      store.get(key);
      const body = await readJson(req, 16 << 10);
      const { person, created } = await store.addPerson(key, body);
      return sendJson(res, created ? 201 : 200, { person });
    } else if ((r = rest.match(/^\/people\/([^/]+)$/)) && m === 'PATCH') {
      store.get(key);
      const body = await readJson(req, 16 << 10);
      return sendJson(res, 200, { person: await store.updatePerson(key, r[1], body) });
    } else if (rest === '/subjects' && m === 'POST') {
      store.get(key);
      const body = await readJson(req, 1 << 20);
      return sendJson(res, 201, { subject: await store.addSubject(key, body, actor(req)) });
    } else if ((r = rest.match(/^\/subjects\/([^/]+)$/))) {
      if (m === 'PATCH') {
        store.get(key);
        const body = await readJson(req, 1 << 20);
        return sendJson(res, 200, { subject: await store.updateSubject(key, r[1], body, actor(req)) });
      }
      if (m === 'DELETE') {
        await store.deleteSubject(key, r[1]);
        res.writeHead(204);
        return res.end();
      }
    } else if (rest === '/files' && m === 'POST') {
      store.get(key);
      const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(type)) {
        throw new HttpError(415, 'not_an_image', 'Send the picture as raw bytes with Content-Type image/png, image/jpeg, image/webp or image/gif.');
      }
      if (limited(res, uploadLimiter, req)) return;
      const buf = await readBody(req, 10 * 1024 * 1024);
      return sendJson(res, 201, { url: await store.saveFile(key, buf) });
    } else if ((r = rest.match(/^\/files\/([^/]+)$/)) && (m === 'GET' || m === 'HEAD')) {
      return serveUpload(req, res, key, r[1]);
    }
    store.get(key);
    throw new HttpError(rest === '' || /^\/(events|people|subjects|files)/.test(rest) ? 405 : 404, rest === '' ? 'method_not_allowed' : 'not_found', 'No such call; see /openapi.json.');
  }
  if (path.startsWith('/api/')) throw new HttpError(404, 'not_found', 'No such call; see /openapi.json.');

  if ((m === 'GET' || m === 'HEAD') && serveStatic(req, res, path)) return;
  return sendText(res, 404, 'text/plain; charset=utf-8', 'Not found');
}

const server = createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  route(req, res).catch((e) => {
    if (res.headersSent) { res.destroy(); return; }
    if (e instanceof HttpError) return sendJson(res, e.status, { error: e.error, message: e.message });
    console.error(e);
    sendJson(res, 500, { error: 'internal', message: 'Something went wrong on our side.' });
  });
});
server.requestTimeout = 120000;
server.headersTimeout = 30000;
server.keepAliveTimeout = 65000;

server.listen(PORT, HOST, () => {
  console.log(`${brand.name} on http://${HOST}:${PORT} · data ${DATA} · web ${existsSync(WEB) ? WEB : `${WEB} (missing: placeholder page)`} · translation ${translator.name}`);
});

const stop = () => {
  store.cache.flush();
  server.close();
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
