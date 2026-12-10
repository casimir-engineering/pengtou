// MCP over Streamable HTTP, stateless: one JSON-RPC message (or batch) per POST,
// answered with plain JSON. Each list has its own endpoint, /q/{key}/mcp.

import { brand } from './brand.js';
import { HttpError } from './util.js';

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const BOARD = { type: 'string', enum: ['backlog', 'next'], description: '"backlog" or "next" (next time you meet); the boards\' labels may be renamed, these ids stay' };
const BY = { type: 'string', description: 'Your person id (p_…), from get_list or add_person' };
const ID = { type: 'string', description: 'Subject id (s_…)' };
const PRIO = { type: 'integer', minimum: 0, maximum: 4, description: '0 none, 1 ★, 2 ★★, 3 ★★★, 4 urgent (!)' };

const TOOLS = [
  {
    name: 'get_list',
    description: 'The whole list: its name, the people (with ids) and every subject with board, priority, sub-subjects (parentId), discussed flag, conclusion and translation (tr). list.boards holds the current labels of the boards. Subjects are only returned with `by`, your person id (add_person first); without it you get the name and the people.',
    inputSchema: { type: 'object', properties: { by: { type: 'string', description: 'Your person id in this list' } } },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'add_person',
    description: 'Add yourself (or someone) to the list. If the name already exists (any case), that person is returned instead. Ask your human which name to use if unsure.',
    inputSchema: { type: 'object', required: ['name'], properties: { name: { type: 'string', minLength: 1, maxLength: 40 }, avatar: { type: 'string', description: 'Picture URL from upload_picture' } } },
  },
  {
    name: 'add_subject',
    description: 'Add a subject to talk about. Description is Markdown; @Name mentions a person. To make it a sub-subject give parentId or parentTitle (exact title, else a unique part of it).',
    inputSchema: {
      type: 'object', required: ['by', 'title'],
      properties: {
        by: BY, title: { type: 'string', minLength: 1, maxLength: 200 }, description: { type: 'string', maxLength: 50000 },
        board: BOARD, priority: PRIO, parentId: { type: 'string' }, parentTitle: { type: 'string' },
      },
    },
  },
  {
    name: 'update_subject',
    description: 'Change any of a subject\'s title, description, board, priority, parentId (null takes it out of its parent), discussed or conclusion (what was decided, Markdown).',
    inputSchema: {
      type: 'object', required: ['id'],
      properties: {
        id: ID, by: BY, title: { type: 'string', minLength: 1, maxLength: 200 }, description: { type: 'string', maxLength: 50000 },
        conclusion: { type: 'string', maxLength: 20000 },
        board: BOARD, priority: PRIO, parentId: { type: ['string', 'null'] }, discussed: { type: 'boolean' },
      },
    },
  },
  {
    name: 'move_subject',
    description: 'Move a subject to next time (next) or back to the backlog. Its sub-subjects follow; a sub-subject moved alone leaves its parent.',
    inputSchema: { type: 'object', required: ['id', 'to'], properties: { id: ID, to: BOARD, by: BY } },
  },
  {
    name: 'set_priority',
    description: 'Set a subject\'s priority.',
    inputSchema: { type: 'object', required: ['id', 'priority'], properties: { id: ID, priority: PRIO, by: BY } },
  },
  {
    name: 'make_subtalk',
    description: 'Put a subject under another one as a sub-subject (one level deep; it moves to the parent\'s board). Give parentId or parentTitle; parentId null takes it out again.',
    inputSchema: { type: 'object', required: ['id'], properties: { id: ID, parentId: { type: ['string', 'null'] }, parentTitle: { type: 'string' }, by: BY } },
  },
  {
    name: 'mark_discussed',
    description: 'Mark a subject as discussed once it has been talked about (it moves, with its sub-subjects, to the board\'s Discussed list), optionally with its conclusion: what was decided (Markdown). discussed: false puts it back on its board.',
    inputSchema: { type: 'object', required: ['id'], properties: { id: ID, discussed: { type: 'boolean', default: true }, conclusion: { type: 'string', maxLength: 20000 }, by: BY } },
  },
  {
    name: 'delete_subject',
    description: 'Delete a subject. Its sub-subjects stay, as top-level subjects on the same board.',
    inputSchema: { type: 'object', required: ['id'], properties: { id: ID, by: BY } },
    annotations: { destructiveHint: true },
  },
  {
    name: 'upload_picture',
    description: 'Upload a picture (PNG, JPEG, WebP or GIF, ≤ 10 MB, base64). Returns its url; put ![what it shows](url) in a description, or use it as a person\'s avatar.',
    inputSchema: { type: 'object', required: ['data'], properties: { data: { type: 'string', description: 'Base64 of the image bytes' }, mimeType: { type: 'string' } } },
  },
];

const str = (v) => (typeof v === 'string' ? v : undefined);

async function callTool(store, key, name, a) {
  switch (name) {
    case 'get_list': {
      const l = store.get(key);
      return l.people.some((p) => p.id === a?.by) ? l : { ...l, subjects: [], locked: true };
    }
    case 'add_person': {
      const { person } = await store.addPerson(key, { name: a.name, avatar: a.avatar });
      return { person };
    }
    case 'add_subject':
      return { subject: await store.addSubject(key, { title: a.title, description: a.description, board: a.board, priority: a.priority, parentId: a.parentId, parentTitle: a.parentTitle }, a.by) };
    case 'update_subject': {
      const body = {};
      for (const f of ['title', 'description', 'conclusion', 'board', 'priority', 'parentId', 'discussed']) if (a[f] !== undefined) body[f] = a[f];
      return { subject: await store.updateSubject(key, str(a.id) || '', body, a.by) };
    }
    case 'move_subject':
      return { subject: await store.updateSubject(key, str(a.id) || '', { board: a.to }, a.by) };
    case 'set_priority':
      return { subject: await store.updateSubject(key, str(a.id) || '', { priority: a.priority }, a.by) };
    case 'make_subtalk': {
      let parentId = a.parentId;
      if (parentId === undefined) {
        const l = store.get(key);
        parentId = store.findByTitle(l, a.parentTitle, a.id).id;
      }
      return { subject: await store.updateSubject(key, str(a.id) || '', { parentId }, a.by) };
    }
    case 'mark_discussed':
      return { subject: await store.updateSubject(key, str(a.id) || '', { discussed: a.discussed ?? true, ...(a.conclusion !== undefined ? { conclusion: a.conclusion } : {}) }, a.by) };
    case 'delete_subject':
      await store.deleteSubject(key, str(a.id) || '');
      return { deleted: a.id };
    case 'upload_picture': {
      if (typeof a.data !== 'string') throw new HttpError(400, 'bad_data', 'data must be the picture as base64.');
      const b64 = a.data.replace(/^data:[^,]*,/, '');
      const buf = Buffer.from(b64, 'base64');
      if (buf.length > 10 * 1024 * 1024) throw new HttpError(413, 'too_large', 'The picture is over 10 MB.');
      const url = await store.saveFile(key, buf);
      return { url, markdown: `![](${url})` };
    }
    default:
      return undefined;
  }
}

async function handleOne(store, key, msg) {
  const isReq = msg && typeof msg === 'object' && msg.jsonrpc === '2.0' && typeof msg.method === 'string';
  const id = msg && Object.hasOwn(msg, 'id') ? msg.id : undefined;
  if (!isReq) return { jsonrpc: '2.0', id: id ?? null, error: { code: -32600, message: 'Invalid request' } };
  if (id === undefined) return null; // a notification (e.g. notifications/initialized): nothing to answer
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  const p = msg.params || {};

  switch (msg.method) {
    case 'initialize': {
      const asked = p.protocolVersion;
      const l = store.get(key);
      return ok({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: brand.short.toLowerCase().replace(/[^a-z0-9]+/g, '-'), title: brand.name, version: '1.0.0' },
        instructions: `This is "${l.list.name}", a shared list of things some people want to talk about together, with two boards: backlog and next (next time they meet; the labels people see may be renamed, see list.boards). You can do everything a person can. First call get_list; if you are not among its people, add_person (ask your human which name to use if unsure), then pass your person id as "by" on every change. Write in English or Chinese; translations appear automatically.`,
      });
    }
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: TOOLS });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === p.name);
      if (!tool) return fail(-32602, `Unknown tool: ${p.name}`);
      const args = p.arguments && typeof p.arguments === 'object' ? p.arguments : {};
      try {
        const out = await callTool(store, key, p.name, args);
        return ok({ content: [{ type: 'text', text: JSON.stringify(out, null, 1) }], structuredContent: out, isError: false });
      } catch (e) {
        if (!(e instanceof HttpError)) throw e;
        return ok({ content: [{ type: 'text', text: `${e.error}: ${e.message}` }], isError: true });
      }
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}

/** Returns [status, body|null]. */
export async function handleMcp(store, key, payload) {
  store.get(key); // 404 for an unknown list
  if (Array.isArray(payload)) {
    if (!payload.length) return [400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Empty batch' } }];
    const out = (await Promise.all(payload.map((m) => handleOne(store, key, m)))).filter(Boolean);
    return out.length ? [200, out] : [202, null];
  }
  const out = await handleOne(store, key, payload);
  return out ? [200, out] : [202, null];
}
