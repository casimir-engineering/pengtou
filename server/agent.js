// What agents read: the Markdown guide for one list, and the OpenAPI document.

import { brand } from './brand.js';
import { ordered } from './store.js';

const PRIORITY = ['', '★ ', '★★ ', '★★★ ', '! '];
const PRIORITY_WORD = ['', ', priority 1', ', priority 2', ', priority 3', ', urgent'];

const oneLine = (s, n) => {
  const t = s.replace(/^\s*(```|~~~)[^]*?^\s*\1.*$/gm, '')
    .split('\n')
    .map((l) => l.replace(/^\s*(?:>\s?)*\s*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d{1,9}[.)]\s+)?/, '').trim())
    .filter(Boolean).join(' · ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '[picture]').replace(/\s+/g, ' ').trim();
  return [...t].length > n ? `${[...t].slice(0, n).join('')}…` : t;
};

function subjectLine(l, s, indent) {
  const who = l.people.find((p) => p.id === s.authorId);
  const tr = s.tr && s.tr.title && s.tr.title !== s.title ? ` (${s.tr.title})` : '';
  let line = `${indent}- ${PRIORITY[s.priority]}**${s.title}**${tr} — \`${s.id}\`${PRIORITY_WORD[s.priority]}` +
    `${who ? `, proposed by ${who.name}` : ''}${s.discussed ? ', discussed' : ''}`;
  if (s.description.trim()) line += `\n${indent}  ${oneLine(s.description, 160)}`;
  return line;
}

function boardSection(l, board, title) {
  const groups = ordered(l.subjects, board);
  if (!groups.length) return `### ${title}\n\nNothing yet.\n`;
  const lines = [];
  for (const { s, children } of groups) {
    lines.push(subjectLine(l, s, ''));
    for (const c of children) lines.push(subjectLine(l, c, '  '));
  }
  return `### ${title}\n\n${lines.join('\n')}\n`;
}

export function agentGuide(l, origin) {
  const key = l.list.key;
  const page = `${origin}/q/${key}`;
  const api = `${origin}/api/q/${key}`;
  const mcp = `${origin}/q/${key}/mcp`;
  const people = l.people.length
    ? l.people.map((p) => `- ${p.name} — \`${p.id}\``).join('\n')
    : '- Nobody yet.';
  const someId = l.subjects[0]?.id || 's_xxxxxx';
  const nameTr = l.list.nameTr && l.list.nameTr !== l.list.name ? ` (${l.list.nameTr})` : '';

  return `# ${l.list.name}${nameTr}

This is a shared list of subjects to talk about in a team's meetings, made with ${brand.name}.
People open it in a browser at ${page}. It has two boards:

- **Backlog**: subjects someone wants to bring up at some point.
- **Next meeting**: what the team plans to talk about at the next meeting.

You can do everything a person can: add subjects, edit them, move them between the boards, set their
priority, put one under another as a sub-subject, tick them once discussed, add pictures, and delete them.
People write in English or Chinese; every subject is translated into the other language automatically, so
write in whichever language your human uses.

## 1. Choose who you are

Every change records who made it. People in this list:

${people}

If you are one of them (or act for one of them and they want it that way), use that id. Otherwise add
yourself under the name your human wants to see; if you are not sure which name, ask them. Adding a name
that already exists returns that person instead of a duplicate.

\`\`\`sh
curl -s -X POST ${api}/people -H 'Content-Type: application/json' -d '{"name": "Your name"}'
\`\`\`

The answer is \`{"person": {"id": "p_…", …}}\`. Keep the id for the calls below:

\`\`\`sh
ME=p_xxxxxx   # your person id
\`\`\`

## 2. The boards now

Default order: priority first, then most recently changed; discussed subjects last. Sub-subjects are
indented under their parent. Priority: ★ to ★★★, and ! for urgent.

${boardSection(l, 'next', 'Next meeting')}
${boardSection(l, 'backlog', 'Backlog')}
This is a snapshot. For the current state, including full descriptions and translations (\`tr\`), read:

\`\`\`sh
curl -s ${api}
\`\`\`

## 3. Doing things

Every change takes your id in the \`X-Person\` header. Subject ids look like \`s_…\`; set \`ID\` to the one you
mean (e.g. \`ID=${someId}\`).

Add a subject (board \`backlog\` or \`next\`; description is Markdown, optional):

\`\`\`sh
curl -s -X POST ${api}/subjects -H 'Content-Type: application/json' -H "X-Person: $ME" \\
  -d '{"title": "Where do we go for the spring trip?", "description": "Three ideas so far.", "board": "next", "priority": 2}'
\`\`\`

Add it as a sub-subject of another (by id, or by \`parentTitle\`: exact title, else a unique part of it):

\`\`\`sh
curl -s -X POST ${api}/subjects -H 'Content-Type: application/json' -H "X-Person: $ME" \\
  -d '{"title": "Who books the train?", "parentTitle": "spring trip"}'
\`\`\`

Edit a subject (send only what changes: \`title\`, \`description\`, \`board\`, \`priority\`, \`parentId\`, \`discussed\`):

\`\`\`sh
curl -s -X PATCH ${api}/subjects/$ID -H 'Content-Type: application/json' -H "X-Person: $ME" \\
  -d '{"description": "## Results\\n- 2.4 GHz: -3 dB\\n- 5 GHz: -4 dB"}'
\`\`\`

Move it to the next meeting, or back to the backlog (its sub-subjects follow it):

\`\`\`sh
curl -s -X PATCH ${api}/subjects/$ID -H 'Content-Type: application/json' -H "X-Person: $ME" -d '{"board": "next"}'
curl -s -X PATCH ${api}/subjects/$ID -H 'Content-Type: application/json' -H "X-Person: $ME" -d '{"board": "backlog"}'
\`\`\`

Set the priority (0 none, 1 ★, 2 ★★, 3 ★★★, 4 urgent !):

\`\`\`sh
curl -s -X PATCH ${api}/subjects/$ID -H 'Content-Type: application/json' -H "X-Person: $ME" -d '{"priority": 3}'
\`\`\`

Put it under another subject, or take it out again:

\`\`\`sh
curl -s -X PATCH ${api}/subjects/$ID -H 'Content-Type: application/json' -H "X-Person: $ME" -d '{"parentId": "s_parent"}'
curl -s -X PATCH ${api}/subjects/$ID -H 'Content-Type: application/json' -H "X-Person: $ME" -d '{"parentId": null}'
\`\`\`

Tick it as discussed (or \`false\` to untick):

\`\`\`sh
curl -s -X PATCH ${api}/subjects/$ID -H 'Content-Type: application/json' -H "X-Person: $ME" -d '{"discussed": true}'
\`\`\`

Delete it (its sub-subjects stay, as ordinary subjects):

\`\`\`sh
curl -s -X DELETE ${api}/subjects/$ID -H "X-Person: $ME"
\`\`\`

Add a picture: upload it (PNG, JPEG, WebP or GIF, up to 10 MB), then put the returned \`url\` in a
description as Markdown, \`![what it shows](url)\`:

\`\`\`sh
curl -s -X POST ${api}/files -H 'Content-Type: image/jpeg' --data-binary @photo.jpg
\`\`\`

Change your name or picture (\`"avatar": null\` removes the picture):

\`\`\`sh
curl -s -X PATCH ${api}/people/$ME -H 'Content-Type: application/json' -d '{"name": "New name", "avatar": "/api/q/${key}/files/f_…"}'
\`\`\`

Rename the list:

\`\`\`sh
curl -s -X PATCH ${api} -H 'Content-Type: application/json' -H "X-Person: $ME" -d '{"name": "Hardware weekly"}'
\`\`\`

Follow changes live (Server-Sent Events; each \`state\` event carries the whole list):

\`\`\`sh
curl -sN ${api}/events
\`\`\`

Errors come back as \`{"error": "…", "message": "…"}\` with status 400 or 404; the message says what to fix.
Full reference: ${origin}/openapi.json

## Conventions

- **Priority**: 0 none, 1 ★, 2 ★★, 3 ★★★, 4 urgent (a red !). Most subjects need none.
- **Mentions**: write \`@Name\` with a person's exact name (any case) in a title or description to point
  them at it, e.g. \`@${l.people[0]?.name || 'Alex'} can you bring the numbers?\`.
- **Sub-subjects** are one level deep and live on their parent's board. Putting a subject under a
  sub-subject puts it under that sub-subject's parent.
- **Descriptions** are Markdown: headings, lists, \`- [ ]\` checkboxes, quotes, \`code\`, links, pictures.
- **Translations** appear in \`tr\` (and \`nameTr\` for the list name) a few seconds after a change. Never
  write them yourself; edit only the original text.
- **Discussed** subjects stay on their board, greyed at the bottom, until someone deletes them.

## MCP

The same actions are available as MCP tools (Streamable HTTP, no sign-in):

\`\`\`
${mcp}
\`\`\`

For example, in a Claude Code or similar client config:

\`\`\`json
{ "mcpServers": { "${brand.short.toLowerCase().replace(/[^a-z0-9]+/g, '-')}": { "type": "http", "url": "${mcp}" } } }
\`\`\`

Tools: \`get_list\`, \`add_person\`, \`add_subject\`, \`update_subject\`, \`move_subject\`, \`set_priority\`,
\`make_subtalk\`, \`mark_discussed\`, \`delete_subject\`, \`upload_picture\`. Pass your person id as \`by\`.
`;
}

export function homeGuide(origin) {
  return `# ${brand.name}

A shared list of subjects to talk about in a team's meetings, with a Backlog and a Next meeting board,
in English and Chinese. Each list lives at its own address; whoever has the address can use it.

Start a new list:

\`\`\`sh
curl -s -X POST ${origin}/api/lists -H 'Content-Type: application/json' -d '{"name": "Hardware weekly"}'
\`\`\`

The answer gives the list's address (\`url\`) and its guide for agents (\`agentGuide\`); read the guide next.
Full API reference: ${origin}/openapi.json
`;
}

// ---- OpenAPI ---------------------------------------------------------------------

export function openapi(origin) {
  const ref = (n) => ({ $ref: `#/components/schemas/${n}` });
  const json = (schema) => ({ 'application/json': { schema } });
  const err = { description: 'Error', content: json(ref('Error')) };
  const keyP = { name: 'key', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-z2-7]{20}$' } };
  const idP = (d) => ({ name: 'id', in: 'path', required: true, description: d, schema: { type: 'string' } });
  const personH = { name: 'X-Person', in: 'header', required: false, description: 'Id of the person acting (or "by" in the body). Required to create a subject.', schema: { type: 'string' } };
  const body = (schema) => ({ required: true, content: json(schema) });

  return {
    openapi: '3.1.0',
    info: {
      title: brand.name,
      version: '1.0.0',
      description: 'Shared lists of meeting subjects with two boards (backlog, next). A list\'s address is its only key: whoever has it can read and change everything. Per-list guide for agents: /q/{key}/agent.md. MCP: /q/{key}/mcp.',
    },
    servers: [{ url: origin }],
    paths: {
      '/api/lists': {
        post: {
          summary: 'Create a list', operationId: 'createList',
          requestBody: body({ type: 'object', required: ['name'], properties: { name: { type: 'string', minLength: 1, maxLength: 80 } } }),
          responses: {
            201: { description: 'Created', content: json({ type: 'object', properties: { key: { type: 'string' }, url: { type: 'string' }, agentGuide: { type: 'string' } } }) },
            400: err, 429: err,
          },
        },
      },
      '/api/q/{key}': {
        parameters: [keyP],
        get: { summary: 'Whole list', operationId: 'getList', responses: { 200: { description: 'State', content: json(ref('State')) }, 404: err } },
        patch: {
          summary: 'Rename the list', operationId: 'renameList', parameters: [personH],
          requestBody: body({ type: 'object', required: ['name'], properties: { name: { type: 'string', minLength: 1, maxLength: 80 } } }),
          responses: { 200: { description: 'State', content: json(ref('State')) }, 400: err, 404: err },
        },
      },
      '/api/q/{key}/events': {
        parameters: [keyP],
        get: {
          summary: 'Live updates (Server-Sent Events)', operationId: 'events',
          description: 'Event "state" with the whole State as data, once on connect and after every change. Comment pings every 25 s.',
          responses: { 200: { description: 'Event stream', content: { 'text/event-stream': { schema: { type: 'string' } } } }, 404: err },
        },
      },
      '/api/q/{key}/people': {
        parameters: [keyP],
        post: {
          summary: 'Add a person', operationId: 'addPerson',
          requestBody: body({ type: 'object', required: ['name'], properties: { name: { type: 'string', minLength: 1, maxLength: 40 }, avatar: { type: ['string', 'null'], description: 'URL from POST /files' } } }),
          responses: {
            200: { description: 'That name already exists: the existing person', content: json({ type: 'object', properties: { person: ref('Person') } }) },
            201: { description: 'Created', content: json({ type: 'object', properties: { person: ref('Person') } }) },
            400: err, 404: err,
          },
        },
      },
      '/api/q/{key}/people/{id}': {
        parameters: [keyP, idP('Person id')],
        patch: {
          summary: 'Rename a person or change their picture', operationId: 'updatePerson',
          requestBody: body({ type: 'object', properties: { name: { type: 'string', minLength: 1, maxLength: 40 }, avatar: { type: ['string', 'null'] } } }),
          responses: { 200: { description: 'Updated', content: json({ type: 'object', properties: { person: ref('Person') } }) }, 400: err, 404: err, 409: err },
        },
      },
      '/api/q/{key}/subjects': {
        parameters: [keyP],
        post: {
          summary: 'Add a subject', operationId: 'addSubject', parameters: [personH],
          requestBody: body({
            type: 'object', required: ['title'],
            properties: {
              title: { type: 'string', minLength: 1, maxLength: 200 },
              description: { type: 'string', maxLength: 50000, description: 'Markdown' },
              board: { type: 'string', enum: ['backlog', 'next'], default: 'backlog' },
              priority: { type: 'integer', minimum: 0, maximum: 4, default: 0 },
              parentId: { type: ['string', 'null'] },
              parentTitle: { type: 'string', description: 'Parent by exact title, else unique case-insensitive part of it' },
              by: { type: 'string', description: 'Person id, if not sent as X-Person' },
            },
          }),
          responses: { 201: { description: 'Created', content: json({ type: 'object', properties: { subject: ref('Subject') } }) }, 400: err, 404: err },
        },
      },
      '/api/q/{key}/subjects/{id}': {
        parameters: [keyP, idP('Subject id')],
        patch: {
          summary: 'Change a subject', operationId: 'updateSubject', parameters: [personH],
          description: 'board without parentId on a sub-subject takes it out of its parent. parentId puts it under that subject (or that subject\'s parent) on the parent\'s board; null takes it out.',
          requestBody: body({
            type: 'object',
            properties: {
              title: { type: 'string', minLength: 1, maxLength: 200 },
              description: { type: 'string', maxLength: 50000 },
              board: { type: 'string', enum: ['backlog', 'next'] },
              priority: { type: 'integer', minimum: 0, maximum: 4 },
              parentId: { type: ['string', 'null'] },
              discussed: { type: 'boolean' },
              by: { type: 'string' },
            },
          }),
          responses: { 200: { description: 'Updated', content: json({ type: 'object', properties: { subject: ref('Subject') } }) }, 400: err, 404: err },
        },
        delete: { summary: 'Delete a subject (its sub-subjects become top-level)', operationId: 'deleteSubject', responses: { 204: { description: 'Deleted' }, 404: err } },
      },
      '/api/q/{key}/files': {
        parameters: [keyP],
        post: {
          summary: 'Upload a picture', operationId: 'uploadFile',
          requestBody: { required: true, content: Object.fromEntries(['image/png', 'image/jpeg', 'image/webp', 'image/gif'].map((t) => [t, { schema: { type: 'string', format: 'binary', maxLength: 10485760 } }])) },
          responses: { 201: { description: 'Stored', content: json({ type: 'object', properties: { url: { type: 'string' } } }) }, 400: err, 404: err, 413: err, 415: err, 429: err },
        },
      },
      '/api/q/{key}/files/{name}': {
        parameters: [keyP, { name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        get: { summary: 'A stored picture', operationId: 'getFile', responses: { 200: { description: 'The image', content: { 'image/*': { schema: { type: 'string', format: 'binary' } } } }, 404: err } },
      },
    },
    components: {
      schemas: {
        Error: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
        List: {
          type: 'object',
          properties: {
            key: { type: 'string' }, name: { type: 'string' }, nameTr: { type: ['string', 'null'] },
            lang: { type: 'string', enum: ['en', 'zh', ''] }, createdAt: { type: 'integer' }, updatedAt: { type: 'integer' }, rev: { type: 'integer' },
          },
        },
        Person: {
          type: 'object',
          properties: { id: { type: 'string' }, name: { type: 'string' }, avatar: { type: ['string', 'null'] }, color: { type: 'string' }, createdAt: { type: 'integer' } },
        },
        Subject: {
          type: 'object',
          properties: {
            id: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' },
            board: { type: 'string', enum: ['backlog', 'next'] },
            priority: { type: 'integer', minimum: 0, maximum: 4, description: '0 none, 1-3 stars, 4 urgent' },
            parentId: { type: ['string', 'null'] }, authorId: { type: 'string' }, updatedBy: { type: ['string', 'null'] },
            discussed: { type: 'boolean' }, mentions: { type: 'array', items: { type: 'string' } },
            lang: { type: 'string', enum: ['en', 'zh', ''] },
            tr: { type: ['object', 'null'], properties: { title: { type: 'string' }, description: { type: 'string' } } },
            createdAt: { type: 'integer' }, updatedAt: { type: 'integer' },
          },
        },
        State: {
          type: 'object',
          properties: { list: ref('List'), people: { type: 'array', items: ref('Person') }, subjects: { type: 'array', items: ref('Subject') } },
        },
      },
    },
  };
}
