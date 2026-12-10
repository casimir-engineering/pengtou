# 碰头 Pengtou

A shared list of things to talk about the next time you meet: with a friend, a partner, a group.
*Pèngtóu* (碰头) means "to put heads together"; a 碰头会 is a quick catch-up.

Live at **https://pengtou.meerkat.orgabots.com**

## Using it

1. Open the site, name a list, and you get its address (`/q/…`). Send that address to your group: anyone who
   has it can read and change the list. There are no accounts.
2. The first time you open a list, say who you are: pick your name or add yourself, with a photo if you like.
3. Two boards: **Backlog** on the left, **Next meeting** on the right. Type a subject into either one.
   Click a board's title to rename it; what it does stays the same.
   On a phone the boards are two tabs on the right edge of the screen; swipe or tap to switch.
4. Each subject is a card showing its title, who proposed it and the start of its description.
   Click a card to open it; a click on its title or text also starts editing right where you clicked. The arrow at the bottom of a card,
   or a click outside the cards, folds it again.
5. Give a subject a priority: ★, ★★, ★★★ or a red **!** for the most important. Cards are ordered by priority,
   then by most recently changed.
6. Send a subject to the next meeting with its arrow button, or drag it there. Drop a card on another card to
   make it a sub-subject, or type `/subtalk` when adding one.
7. On the next-meeting board the arrow is a check: press it once you've talked about a subject and it
   moves to **Discussed**, folded under the second board (its own tab on a phone), wherever it came from. Any subject can be marked as discussed from
   its card. Discussed subjects still open, edit and drag like any other, and can be brought back.
   The **search** line at the top finds subjects as you type, closest first: by their words in either
   language, and by meaning (a small word-vector table in `server/model`, read by the server; nothing
   leaves the server except a Chinese query, which it translates like the subjects).
   Subjects are only sent to someone who has said who they are in the list (the page asks first;
   the API takes the person's id in `X-Person`).
8. Every subject has a **Conclusion** you can write at any time, under its description. Discussed
   subjects show its first line when folded.

Also:

- `@` mentions a person; `/` lists the commands (`/subtalk`, `/next`, `/backlog`, `/p1` `/p2` `/p3`, `/urgent`).
- Descriptions are Markdown, but you never see the code: type `## `, `- `, `- [ ] `, `**bold**` and it turns
  into the heading, list, checkbox or bold text as you go. Put the caret back in it to see the Markdown again.
- Paste or drop pictures into a description.
- A theme that follows the sun where you are: white by day, a sunset through orange, purple and deep blue,
  dark at night. Or pick always light / always dark.
- English and 简体中文: the page follows your browser's language, and subjects written in the other language
  are shown translated, with the original one click away.
- Open pages update live.
- Short sounds when you pick up, drop or send a card; the speaker button turns them off.

## For AI agents

Give an agent the list's address and it can do everything a person can. Fetching the address without asking
for HTML returns a Markdown guide, also at `/q/{key}/agent.md`: who is on the list, the current subjects, and
every call as a ready-to-run `curl`. The same actions are available as MCP tools at `/q/{key}/mcp`
(Streamable HTTP), and the REST API is described at `/openapi.json`.

```bash
curl https://pengtou.meerkat.orgabots.com/q/YOUR_LIST_KEY/agent.md
```

## Running it

Needs Node 22 or later. The server has no dependencies.

```bash
cd web && npm ci && npm run build && cd ..
```

```bash
PORT=8787 node server/index.js
```

For development, run the server as above and `npm run dev` in `web/` (it proxies the API to port 8787).

| Variable | Default | |
|---|---|---|
| `PORT`, `HOST` | `8787`, `0.0.0.0` | |
| `APP_DATA` | `./data` | Lists (one JSON file each), pictures and the translation cache. Back this folder up. |
| `APP_BASE_URL` | from the request | Public address, used in the agent guide. |
| `APP_TRANSLATE` | `google-free` | `google-free` (no key), `deepl`, `google` or `off`. Called from the server only. |
| `APP_TRANSLATE_KEY` | | Key for `deepl` or `google`. |

The browser never contacts any host but the one serving the app: fonts, scripts and sounds are all local, so
it works behind the mainland China firewall as long as your server is reachable.

### Docker

`Dockerfile` builds the client and the server into one image listening on 8080 with data in `/data`.
`deploy/` has the compose file, an nginx server block (buffering off, for live updates) and `deploy.sh`,
which builds the client locally, sends it with the server over SSH and builds a small image there.

### Renaming

The product name is only in `brand.json` (plus this README and the defaults in `deploy/`).

## How it is built

- `server/` — plain Node HTTP server: REST API, live updates over server-sent events, translation, the agent
  guide, OpenAPI and MCP.
- `web/` — Preact + TypeScript + Vite. The description editor is CodeMirror 6 with a live-preview plugin,
  loaded only when you edit.
- `design/DESIGN.md` — the design notes: tokens, components, motion, sound and the sky ramp.

## License

Apache-2.0
