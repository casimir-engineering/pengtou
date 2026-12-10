# Pengtou (碰头) — specification

A shared list of things friends or family want to talk about next time they meet. Two boards: **Backlog** and
**Next meeting** (their labels can be renamed; the ids `backlog` / `next` and their behaviour stay).
Bilingual English / Simplified Chinese (mainland), with automatic translation. No accounts: whoever has a
list's address can do everything on it, people and AI agents alike.

Live address: `https://pengtou.meerkat.orgabots.com`. The repo is public, so no
secrets, private hostnames' credentials or personal data in the repo).

## Naming

The product name lives only in `brand.json` at the repo root (`name`, `nameZh`, `short`). The server reads it
at start; the client imports it at build time. Code, env vars (`APP_*`), headers (`X-Person`), CSS classes
(`q-`) and localStorage keys (`szq:`) never contain it, so renaming is one file.

## Stack (fixed)

- `server/` — Node 22+, plain ESM JavaScript, no build step, as few dependencies as possible. One JSON file per
  list under `$APP_DATA` (default `./data`), uploaded files beside it. Serves the built client from `web/dist`.
- `web/` — Vite + Preact + TypeScript. Everything self-hosted: **no request from the browser to any host but
  our own** (no Google Fonts, no CDNs, no analytics). Must work in mainland China browsers, including WeChat's
  in-app browser and recent Safari/Chrome/Edge/Huawei/Xiaomi browsers.
- Dev: server on `127.0.0.1:8787` (`PORT`), Vite dev server proxies `/api`, `/q/*/agent.md`, `/q/*/mcp`.

## Addresses

| Address | What |
|---|---|
| `/` | Home: make a new list (name it), and "lists opened on this device" (from localStorage). |
| `/q/{key}` | A list. `key` = 20 random chars of `a-z2-7`, unguessable. The address is the only access control. |
| `/q/{key}/agent.md` | Plain-Markdown guide for AI agents: what this is, the people, current subjects, every API call with this list's real URLs, MCP endpoint. |
| `/q/{key}/mcp` | MCP server (Streamable HTTP, stateless, JSON responses) exposing the same actions as tools. |
| `/openapi.json` | OpenAPI 3.1 for the REST API. |
| `/healthz` | `ok` |

`GET /q/{key}` returns the app's HTML to browsers. Because agents fetch that same address:
- when `Accept` does not contain `text/html`, return the agent guide (Markdown) instead;
- the HTML itself carries, inside `<div id="app">` (replaced when the app mounts), a short plain-text block:
  what the page is, "AI agents: read {origin}/q/{key}/agent.md", plus `<link rel="alternate" type="text/markdown" href="/q/{key}/agent.md">` in the head.
Unknown key → 404 page / `{"error":"not_found"}`.

## Data model

```jsonc
// GET /api/q/{key}
{
  "list": { "key": "…", "name": "Kim and Kelly", "nameTr": "小金和小凯" | null, "lang": "en",
            // board labels: name null = the default label, localized by the client; nameTr like the list name.
            // PATCH /api/q/{key} {"boards": {"next": {"name": "Saturday"}}} renames (1–40 chars; null/"" resets).
            // Lists saved before this field load with both names null.
            "boards": { "backlog": { "name": null, "nameTr": null, "lang": "" },
                        "next": { "name": "Saturday", "nameTr": "周六", "lang": "en" } },
            "createdAt": 1765300000000, "updatedAt": 1765300000000, "rev": 42 },
  "people": [ { "id": "p_ab12cd", "name": "Alex", "avatar": "/api/q/{key}/files/f_x1.webp" | null,
                "color": "#7a5cff", "createdAt": 0 } ],
  "subjects": [ {
      "id": "s_9f3k2a",
      "title": "Where do we go for the spring trip?",
      "description": "markdown source, may be empty",
      "board": "backlog" | "next",
      "priority": 0,              // 0 none, 1 ★, 2 ★★, 3 ★★★, 4 = red "!" (most important)
      "parentId": null,           // id of the parent subject for a sub-subject
      "authorId": "p_ab12cd",     // who proposed it
      "updatedBy": "p_ab12cd",
      "conclusion": "",           // what was decided (Markdown, ≤ 20 000 chars); writable any time; translated in tr
      "discussed": false,         // talked about: off the board, in its Discussed list
      "mentions": ["p_zz91aa"],   // people @-mentioned in title, description or conclusion (server computes)
      "lang": "en" | "zh" | "",   // language it was written in (server detects: any Han char → zh)
      "tr": { "title": "…", "description": "…" } | null,  // the other language; null until translated
      "createdAt": 0, "updatedAt": 0   // updatedAt = last change to title/description/priority/board/parent/discussed
  } ]
}
```

Rules the server enforces:
- **Sub-subjects are one level deep.** Setting `parentId` to a subject that is itself a child attaches to that
  subject's parent. If the subject being attached has children, they become children of the new parent too.
  A subject cannot be its own parent.
- **A child lives on its parent's board.** Moving a parent moves its children. Moving a child alone to the
  other board (PATCH `board` without `parentId`) detaches it (`parentId: null`). Setting `parentId` puts the
  subject on the parent's board.
- Deleting a parent promotes its children to top level (same board).
- Limits: title 1–200 chars after trimming (single line), description ≤ 50 000 chars, person name 1–40 chars,
  list name 1–80, ≤ 2 000 subjects and ≤ 200 people per list. Bad input → `400 {"error":"…","message":"…"}`.
- `mentions`: a mention is `@Name` where `Name` is an existing person's name, matched case-insensitively,
  longest name first, and the character after it is not a letter/digit. Same rule on the client for rendering.

**Default order** (client renders; agent.md lists in this order): top-level subjects by `priority` desc, then
`updatedAt` desc; discussed ones after all others. Children under their parent, same ordering.

## REST API

All under `/api`. JSON in and out, UTF-8. CORS open (`*`). Who is acting: header `X-Person: {personId}`
(or `"by": "{personId}"` in the JSON body); required for creating a subject, optional elsewhere (sets `updatedBy`).

| Call | Body | Returns |
|---|---|---|
| `POST /api/lists` | `{name}` | `201 {key, url, agentGuide}` |
| `GET /api/q/{key}` | | full state (above) |
| `GET /api/q/{key}/events` | | SSE. Event `state` with the full state as data: once on connect, then after every change. Comment ping every 25 s. |
| `PATCH /api/q/{key}` | `{name}` | state |
| `POST /api/q/{key}/people` | `{name, avatar?}` | `201 {person}`; a name already taken (case-insensitive) returns that existing person with `200` |
| `PATCH /api/q/{key}/people/{id}` | `{name?, avatar?}` (`avatar: null` removes) | `{person}` |
| `POST /api/q/{key}/subjects` | `{title, description?, board?="backlog", priority?=0, parentId?, parentTitle?}` | `201 {subject}` |
| `PATCH /api/q/{key}/subjects/{id}` | any of `{title, description, board, priority, parentId, discussed}` | `{subject}` |
| `DELETE /api/q/{key}/subjects/{id}` | | `204` |
| `POST /api/q/{key}/files` | raw image bytes, `Content-Type: image/png|jpeg|webp|gif`, ≤ 10 MB | `201 {url}` (`/api/q/{key}/files/f_….ext`) |
| `GET /api/q/{key}/files/{name}` | | the image, `Cache-Control: public, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff` |

`parentTitle` (create only) is a convenience for agents: the parent found by exact, else unique case-insensitive
substring match of its title. The server checks the image's magic bytes and stores it as is (the browser client
downsizes before upload: avatars to 256 px square, description pictures to ≤ 1600 px, WebP or JPEG).
In descriptions, pictures are plain Markdown: `![alt](/api/q/{key}/files/f_….webp)`.

Every mutation bumps `list.rev`, saves atomically (write temp + rename), and pushes `state` to SSE listeners.

## Translation (server)

Each subject's title and description, and the list name, are translated once into the other
language (en ↔ zh-CN), 1.5 s after the last edit, and stored (`tr`, `nameTr`); listeners get a new `state` when
it lands. Provider from `APP_TRANSLATE` = `google-free` (default, no key, the server is in Hong Kong) |
`deepl` | `google` | `off`, key in `APP_TRANSLATE_KEY`. Pause the provider for 5 min after 3 failures in a
row. Cache by text hash so unchanged text is never re-sent. Markdown must survive: translate line by line,
keep leading block markers (`#`, `-`, `1.`, `>`, `- [ ]`), and protect code spans/fences, URLs, link and image
targets and `@mentions` from translation.

## Agents

`/q/{key}/agent.md` is written for an AI agent that was handed only the list's address. It says: what the app
is; "you can do everything a person can"; first choose who you are (list of people with ids; create yourself
with `POST …/people` if missing, ask your human which name to use if unsure); the current boards in default
order (titles, priority, proposer, ids, sub-subjects indented); each API call as a ready-to-run `curl` with this
list's URL; conventions (priority scale, `@Name` mentions, sub-subjects via `parentId`/`parentTitle`, pictures);
the MCP endpoint. MCP tools: `get_list`, `add_person`, `add_subject`, `update_subject`, `move_subject`
(to backlog / next), `set_priority`, `make_subtalk`, `mark_discussed` (optional `conclusion`), `delete_subject`,
`upload_picture` (base64).

## Client behaviour

- **Who are you.** First time on a list: a sheet "Who are you?" with existing people (avatar + name) and "New
  person" (name, optional photo). Choice kept in localStorage per list; switchable from the header avatar.
  Profile picture editable there. No picture → initials on the person's colour.
- **Two boards.** Desktop (≥ 760 px): two columns, Backlog left, Next meeting right. Each has a composer at the
  top so anyone can add a subject straight into either board.
- **Mobile.** One board at a time, full width. The two boards are tabs fixed on the right edge, like the index
  tabs of an address book; tab labels are rotated 90° (rotated text, not upright stacked letters; Chinese too).
  Swipe left/right also switches. Dragging a card onto a tab drops it in that board.
- **Subject card.** Short: priority mark, title, proposer's avatar + name, first ~2 lines of the description
  (rendered, not raw Markdown), sub-subject count. Click the description (anywhere) or the "more" button to
  expand in place to the full rendered description; a pencil button edits. Priority control on the card:
  none / ★ / ★★ / ★★★ / red **!**. Primary button: → on Backlog cards ("Add to <next board>"), ✓ on Next
  meeting cards ("Talked about it"). Backlog cards also have a ✓ "Mark as discussed" (shown on hover/focus on
  desktop). "Back to <backlog board>", "Make it a subject of its own" and Delete live in the overflow menu;
  delete and mark-as-discussed both give an undo toast rather than a confirm dialog. Clicking the title or
  the chevron opens a card.
- **Conclusion.** An open card always shows a Conclusion block under the description, writable in place at
  any time (a quiet "What did you conclude?" prompt → the live editor; saved on blur / ⌘↵ / debounced),
  rendered and translated like the description once written. Closed discussed cards show its first line.
- **Discussed.** Discussed subjects (`discussed: true`) leave the board. Each board ends with a collapsed
  "Discussed · n" row (open/closed remembered per list) listing them, quiet but otherwise normal cards
  (open, edit, priority, menu, drag), each with a Restore button. Dropping one on a board or a card puts it
  back there, not discussed; dropping a card on a board's Discussed row marks it discussed on that board.
  A discussed parent takes its sub-subjects along; a sub-subject discussed alone shows there on its own and
  goes back under its parent when restored.
- **Board names.** Click a board's title to rename it in place (Enter saves, Escape cancels, empty = default
  name). The label shows everywhere the board is named (titles, phone tabs, tooltips, menus, agent guide),
  translated like the list name.
- **Sub-subjects.** Shown nested under the parent (indented, lighter). Made by dropping a card on another card,
  or in the composer by typing `/subtalk` (autocomplete after `/`), which then asks which subject it goes
  under (autocomplete on titles). Drag a child out onto a board to detach.
- **Drag and drop.** Pointer-based (mouse, touch with long-press ~350 ms, pen). Targets: a board (move), a card
  (become its sub-subject). Clear visual lift and drop targets. Sounds on pick-up, drop, and send-to-next.
- **Composer.** Title line + optional description; `@` opens people autocomplete; `/` opens commands
  (`/subtalk`, `/backlog`, `/next`, `/p1` `/p2` `/p3` `/urgent`). Enter adds; Shift+Enter new line. Paste or
  drop a picture → uploaded and inserted.
- **Description editor.** Markdown under the hood, never raw on screen except where the caret is: you type
  `## `, `- `, `1. `, `- [ ] `, `> `, `**bold**`, `` `code` ``, links, and it renders as you go (on space / new
  line); putting the caret in a rendered element shows its Markdown again (Obsidian "live preview" behaviour).
  Pictures by paste, drop or a button. `@` autocomplete works here too. Saves on blur / ⌘↵ and debounced.
- **Languages.** UI in English or 简体中文 from the browser language, with a toggle (kept in localStorage). Each
  subject is shown in the reader's language (translation if it was written in the other one), with a small
  "translated · show original" affordance when expanded. Editing always edits the original text.
- **Live.** Everything updates live over SSE; optimistic updates on your own actions; reconnects quietly.
- **Sounds.** Short, subtle, physical (a wooden token picked up / set on a table / slid across). Synthesised
  with Web Audio or tiny self-hosted samples. A mute toggle, remembered.

## UI text

This is for friends and family, not a work tool. Every string is written for its reader — someone in the
group planning what to talk about, or a friend reading in Chinese —
and answers what they are wondering at that spot (what is this, what can I do, what happens next). Never
describe the mechanism (keys, storage, sync). If nothing needs saying, say nothing. Chinese is natural
mainland Simplified Chinese, not word-for-word.
