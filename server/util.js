import { randomBytes } from 'node:crypto';

export const KEY_RE = /^[a-z2-7]{20}$/;
export const PERSON_ID_RE = /^p_[a-z0-9]{6,12}$/;
export const SUBJECT_ID_RE = /^s_[a-z0-9]{6,12}$/;
export const FILE_NAME_RE = /^f_[a-z0-9]{8,32}\.(png|jpg|webp|gif)$/;

const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
const B36 = 'abcdefghijklmnopqrstuvwxyz0123456789';

function randomFrom(alphabet, n) {
  // rejection-free for 32; for 36 use 252 cut-off to stay unbiased
  const out = [];
  const limit = 256 - (256 % alphabet.length);
  while (out.length < n) {
    for (const b of randomBytes(n * 2)) {
      if (b < limit) out.push(alphabet[b % alphabet.length]);
      if (out.length === n) break;
    }
  }
  return out.join('');
}

export const newKey = () => randomFrom(B32, 20);
export const newId = (prefix, n = 6) => `${prefix}_${randomFrom(B36, n)}`;

export class HttpError extends Error {
  constructor(status, error, message) {
    super(message || error);
    this.status = status;
    this.error = error;
  }
}
export const bad = (error, message) => new HttpError(400, error, message);
export const notFound = (message = 'No such list.') => new HttpError(404, 'not_found', message);

/** Read a request body up to `limit` bytes. */
export function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    if (declared > limit) {
      reject(new HttpError(413, 'too_large', `The body is over ${limit} bytes.`));
      req.resume();
      return;
    }
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > limit) {
        done = true;
        reject(new HttpError(413, 'too_large', `The body is over ${limit} bytes.`));
        req.resume();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => { if (!done) { done = true; resolve(Buffer.concat(chunks)); } });
    req.on('error', (e) => { if (!done) { done = true; reject(e); } });
  });
}

export async function readJson(req, limit = 1 << 20) {
  const buf = await readBody(req, limit);
  if (buf.length === 0) return {};
  let v;
  try {
    v = JSON.parse(buf.toString('utf8'));
  } catch {
    throw bad('bad_json', 'The body is not valid JSON.');
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad('bad_json', 'The body must be a JSON object.');
  return v;
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Any Han character → zh; otherwise a Latin letter → en; else "". */
export function detectLang(s) {
  if (!s) return '';
  if (/\p{Script=Han}/u.test(s)) return 'zh';
  if (/\p{Script=Latin}/u.test(s)) return 'en';
  return '';
}

/** Image type from magic bytes, or null. */
export function sniffImage(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return { ext: 'png', type: 'image/png' };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', type: 'image/jpeg' };
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return { ext: 'webp', type: 'image/webp' };
  if (buf.length >= 6 && (buf.toString('latin1', 0, 6) === 'GIF87a' || buf.toString('latin1', 0, 6) === 'GIF89a')) return { ext: 'gif', type: 'image/gif' };
  return null;
}

export const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

/** Simple in-memory token bucket per IP. */
export class RateLimiter {
  constructor(capacity, refillPerSec) {
    this.capacity = capacity;
    this.rate = refillPerSec;
    this.buckets = new Map();
  }
  take(ip) {
    const now = Date.now() / 1000;
    let b = this.buckets.get(ip);
    if (!b) {
      b = { tokens: this.capacity, at: now };
      this.buckets.set(ip, b);
      if (this.buckets.size > 50000) this.sweep(now);
    }
    b.tokens = Math.min(this.capacity, b.tokens + (now - b.at) * this.rate);
    b.at = now;
    if (b.tokens >= 1) { b.tokens -= 1; return 0; }
    return Math.ceil((1 - b.tokens) / this.rate);
  }
  sweep(now) {
    for (const [ip, b] of this.buckets) {
      if (b.tokens + (now - b.at) * this.rate >= this.capacity) this.buckets.delete(ip);
    }
  }
}

function isPrivateAddr(a) {
  if (!a) return false;
  a = a.replace(/^::ffff:/, '');
  return a === '127.0.0.1' || a === '::1' || /^10\./.test(a) || /^192\.168\./.test(a) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(a) || /^f[cd][0-9a-f]{2}:/i.test(a) || /^fe80:/i.test(a);
}

/** Client IP: the socket's, or the address the local proxy reports. */
export function clientIp(req) {
  const sock = req.socket.remoteAddress || '';
  if (isPrivateAddr(sock)) {
    // X-Real-IP is set by the proxy itself; the first X-Forwarded-For hop can be
    // sent by the client, so prefer the last one (the address the proxy saw).
    const real = req.headers['x-real-ip'];
    if (typeof real === 'string' && real.trim()) return real.trim().slice(0, 64);
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) return xff.split(',').pop().trim().slice(0, 64);
  }
  return sock.replace(/^::ffff:/, '');
}
