# Design

## The idea

Pure, neutral and friendly. By day the page is plain white with near-black ink; subjects are rounded
cards told apart by a hairline and the faintest shadow, not by a tint. Structure comes from hairlines
and whitespace. One accent (blue: links, mentions, drop targets) and one loud thing: the red "!" seal.
Every card has a narrow left margin, like a notebook's, where the priority mark sits. Picking a card up
lifts and tilts it; talked-about cards sink back into the page. Corners are generously round, buttons
are pills.

The colours follow the sky. At night the page is neutral charcoal. In between it goes through a sunset
(soft orange glowing from the bottom of the window, light purple above, then deep blue) or a sunrise
(the cooler, pinker way back), with the cards staying calm reading surfaces throughout.

Open `design/mock.html` (views are listed in the comment at its top; add `&lang=zh` for Chinese).
It is the reference for markup and class names. The bar at its bottom left scrubs through the sunset and
sunrise. `design/screenshots/` holds renders of every view at 1440×900 (`-d-`), 390×844 (`-m-`) and
360×740 (`-s-`), English and Chinese, light and `-dark`, plus `sky-…` files: moments of the ramp.

## Files

| File | What |
|---|---|
| `web/src/styles/index.css` | Import this one file from the app entry. It pulls in the rest, in order. |
| `tokens.css` | Colours (day in `:root`, night in `:root[data-theme="dark"]`), type, spacing, radii, shadows, motion, layout sizes. |
| `fonts.css` | Inter (variable, latin, woff2) from `@fontsource-variable/inter`, self-hosted. No Chinese webfont. |
| `base.css` | Reset, page, language rules, `.q-sr`, `.q-dragging`. |
| `controls.css` | Icons, icon buttons, buttons, inputs, avatars, stars and seal, chips, tooltips, reconnecting hint. |
| `md.css` | Description typography (`.md`), the live editor look, mention chips. |
| `layout.css` | Header, boards, composer, empty state, phone layout and index tabs. |
| `card.css` | The subject card in every state, sub-subjects, drag and drop, travel animations. |
| `overlays.css` | Popovers, card menu, priority row, "Who are you?" sheet, undo toast. |
| `home.css` | Home page, not-found page. |
| `web/src/icons.tsx` | `IconPencil`, `IconChevronDown`, `IconChevronLeft`, `IconArrowRight`, `IconArrowLeft`, `IconStar` (`filled`), `IconExclamation`, `IconCheck`, `IconDots`, `IconImage`, `IconPlus`, `IconMinus`, `IconSpeakerOn`, `IconSpeakerOff`, `IconGlobe`, `IconGrip`, `IconPersonPlus`, `IconX`, `IconNest`, `IconUnnest`, `IconTrash`, `IconSun`, `IconMoon`, `IconThemeAuto`. All render `<svg class="q-icon">`; pass `class="q-icon--sm"` for 14 px. |
| `web/src/sound.ts` | `initSound()`, `play(name)`, `setMuted(b)`, `isMuted()`. |
| `web/src/sky.ts` | Data only: `TOKENS`, `DUSK`, `DAWN`, `FLIP`, types `Stop`, `Scheme`. The colours of every moment between day and night. |
| `design/sky-data.js` | Mock only: a copy of the same ramps for the static mock. |

## Tokens (see `tokens.css` for all)

| | Day (`:root`, t = 0) | Night (`[data-theme="dark"]`, t = 1) |
|---|---|---|
| Ground `--q-sky-top`, `--q-sky-horizon`, `--q-paper` | #ffffff | #191919 |
| Cards `--q-sheet` · floating `--q-pop` | #ffffff · #ffffff | #222222 · #2a2a2a |
| Ink `--q-ink` / `-2` / `-3` / `-4` | #1b1b1c / #55575c / #696c72 / #a7a9ae | #e6e6e6 / #b5b5b5 / #999999 / #646464 |
| Hairlines `--q-rule`, `--q-rule-2` | #111214 at 9 % and 20 % | white at 9 % and 22 % |
| Fills `--q-hover`, `--q-press`, tab strip veil `--q-paper-2` | #111214 at 5 %, 9 %, 4 % | white at 6.5 %, 11 %; black at 25 % |
| Accent `--q-accent` (`-tint`, `-wash`) | #2c5cc5 | #9bbaf5 |
| Seal `--q-red` with `--q-on-red` | #d63526, white | #eb5545, #191919 |
| Text on ink surfaces `--q-on-ink` | #ffffff | #191919 |
| Card ring `--q-edge`, `--q-edge-2` · shadows `--q-shade-1`, `--q-shade-2` | #111214 at 8 %, 11 % · 6 %, 24 % | white at 7 %, 14 % · none, black at 70 % |

- Type: `--q-font` = Inter, then PingFang SC, HarmonyOS Sans SC, MiSans, Noto Sans SC, Source Han Sans SC, Microsoft YaHei, system. Sizes `--q-fs-xs` 12 · `sm` 13 · `md` 15 · `lg` 17 · `xl` 22 · `2xl` 34. Weights 400 / 500 / 600.
- Space `--q-s1…s8` = 4 8 12 16 24 32 48 72.
- Radii: `--q-r1` 6 (chips, code, pictures) · `--q-r2` 10 (menu rows, sub-cards, thumbnails) · `--q-r-card` 14 (cards) · `--q-r3` 16 (popovers, toast, tabs) · `--q-r4` 22 (sheets) · `--q-r-pill` (buttons, icon buttons).
- Shadows `--q-shadow-slip` (lying flat), `-hover`, `-lift` (in the hand), `-pop`, `-toast`, `-under`, `-nest`; all built from the colour tokens, so they follow the theme.
- Motion `--q-t1` 120 ms, `--q-t2` 200 ms, `--q-t3` 340 ms; `--q-ease`, `--q-ease-travel`. All collapse under `prefers-reduced-motion`.
- Layout `--q-margin` (card margin: 44 px, 40 on phones), `--q-tap` (32 px, 44 on phones), `--q-tabs-w` (34 px on phones), `--q-header-h`.

## Theme: the sky

The reader chooses **Auto** (default), **Light** or **Dark** with one header button. The app owns the logic;
the CSS only reads custom properties.

- `web/src/sky.ts` exports `TOKENS` (the 25 colour properties in the table above), and two ramps of
  stops `{ t, scheme, v }`: `DUSK` (sunset, played t 0 → 1) and `DAWN` (sunrise, played t 1 → 0).
  t = 0 is exactly the day values in `:root`; t = 1 is exactly the night values.
- To show a moment t: take the two neighbouring stops, mix every token between them (OKLab or linear
  RGB, alpha linearly), write the results on `<html>` as inline custom properties, and set
  `data-theme` and `color-scheme` to the nearer stop's `scheme` (`light` or `dark`).
- Auto: t follows the sun where the reader is (about +6° above the horizon → 0, about −8° → 1), on
  `DUSK` in the evening and `DAWN` in the morning. Light and Dark: play the whole ramp to t = 0 or 1 in 1.5 s.
- The ground is a fixed layer behind the page (`body::before`): `--q-sky-top` for the top fifth of the
  window, then a gradient down to `--q-sky-horizon`. `--q-paper` always equals `--q-sky-top`, so the
  header and the sticky composer sit on it without a seam. The phone tab strip is a veil (`--q-paper-2`)
  over the sky, and the open tab is a gap in it.
- The crossover: up to t = `FLIP` (0.56) ink is dark and cards are light while the sky goes peach, then
  lilac, then a mid purple. Between 0.56 and 0.561 ink and cards change sides together, onto an indigo
  sky. That step is instant on purpose (there is no readable half-way), so do not rest on a t inside it.
  Everywhere else text keeps at least 4.5:1 on cards, popovers and both ends of the sky (meta text and
  links on the bare sky at least 3:1), checked every 0.001 of t with both mixing methods.
- Without a script, or before it runs, the page is the day theme; `data-theme="dark"` alone gives night.

**Theme button** (header, after the mute button; on the home page inside `.q-home__tools` next to `.q-lang`):
`<button class="q-iconbtn q-theme" data-mode="auto|light|dark" aria-label="…" data-tip="…" data-tip-side="below end">`
with `IconThemeAuto`, `IconSun` or `IconMoon`. A click moves auto → light → dark → auto. Label and tooltip
name the current state:

| State | English | 中文 |
|---|---|---|
| auto | Theme: follows sunrise and sunset where you are | 外观：跟随你所在地的日出日落 |
| light | Theme: always light | 外观：始终浅色 |
| dark | Theme: always dark | 外观：始终深色 |

**Languages.** Put `lang="en"` or `lang="zh-CN"` on `<html>` for the interface language, and on any
element whose text is in the other language (a subject shown in its original, a Chinese list name on an
English page, an avatar holding a Chinese character). `[lang|=zh]` switches to Chinese punctuation,
1.7 line height and no tracking; `[lang|=en]` switches back. Do not set `font-feature-settings` globally:
it disturbs PingFang's punctuation.

## Components (class reference; copy markup from the mock)

**Header** `.q-header` › `a.q-header__home` (`IconChevronLeft` + `span.q-header__brand` = brand text; text on
desktop, arrow on phones) · `.q-header__title` › `h1.q-header__name` › `button.q-header__name-btn` ›
`span.q-header__name-text` + `IconPencil`; while renaming swap the `h1` for `input.q-header__name-input` ·
`.q-header__tools` › `.q-conn` (only while reconnecting; wrap its text in a `span`), `.q-lang` ›
`button.q-lang__opt` (`--on`), mute `button.q-iconbtn` (`aria-pressed`, `IconSpeakerOn/Off`), theme `button.q-iconbtn.q-theme` (see above),
`button.q-header__me` › `.q-avatar.q-avatar--md`.

**Boards** `main.q-boards[data-board=backlog|next]` › `section.q-board.q-board--backlog|--next` ›
`.q-board__head` (`h2.q-board__title`, `.q-board__count`), `form.q-composer`, `ol.q-board__list`,
then `.q-board__divider` + a second `ol.q-board__list` for discussed subjects, or `p.q-empty`.
`.q-board--drop` while a card is held over it. `data-board` decides which board a phone shows.

**Index tabs (phones)** `nav.q-tabs` › `button.q-tab` (`--on` or `aria-selected=true`) ›
`span.q-tab__in` › `span.q-tab__label` + `span.q-tab__count`. `.q-tab--drop` while a card is held over it,
`.q-tab--bump` (one-shot animation) when a card was just sent there. Labels are rotated a quarter turn with
`writing-mode: vertical-rl; text-orientation: sideways` on `.q-tab__in`, so Chinese is rotated too, never stacked.

**Composer** `form.q-composer` (`--open` while writing) › `IconPlus.q-composer__plus`,
`.q-composer__title` (an `input`, or a one-line contenteditable with `data-placeholder`),
`button.q-btn.q-btn--primary.q-composer__add`, `.q-composer__more` › `.q-composer__chips` (› `.q-chip` ›
content + `button.q-chip__x`), `.q-composer__desc.md.md--editor`, `.q-composer__bar` (picture
`button.q-iconbtn`, `.q-composer__hint`). `--filedrop` while a picture is dragged over it. On phones the
composer is sticky under the header, so it stays visible above the keyboard.

**Card** `li.q-card` with flat children, in this order: `button.q-prio` · `h3.q-card__title` ·
`.q-card__actions` (`button.q-iconbtn.q-card__tick[aria-pressed]` › `span.q-tick` › `IconCheck`;
`.q-card__edit`; `.q-card__menu`; `.q-card__send`, last) · `.q-card__body` (› `.md.md--clamp` when closed,
`.md` when open; optional `img.q-card__thumb`) · `.q-card__foot` (`.q-card__by` › `.q-avatar--xs` +
`.q-card__by-name`; `.q-card__subs` › `IconNest` + count; `.q-card__tr` when open and translated) ·
`button.q-iconbtn.q-card__more` (only when there is a description) · `ol.q-card__children` ›
`li.q-card.q-card--child` (same anatomy; closed it is one line).
States: `--open`, `--editing` (with `--open`; title becomes `input.q-card__title-input`, body holds
`.q-editor` › `.md.md--editor` + `.q-editor__bar`), `--discussed`, `--ghost`, `--dragging` (+ `--over`),
`--drop-nest` (+ a `.q-card__nest-hint` child), `--settle`, `--travel`, `--leave-right`, `--enter`, `--leave`.
The grid places the same children differently on phones (actions beside the foot, "more" in the top corner).

**Priority** in `button.q-prio`: nothing set → add `.q-prio--none` and an outline `IconStar`; 1–3 →
`span.q-stars` with that many `IconStar filled`; 4 → `span.q-seal` containing `!`. Clicking opens
`.q-pop.q-prio-menu` › `.q-prio-row` › 5 × `button.q-prio-row__opt` (`--on`). The same `.q-prio-row` is the
first row of the card menu, which is how priority is set on touch screens.

**Popovers** `.q-pop` (app sets position; `--up` when opening upwards) › optional `.q-pop__label`,
`button.q-pop__item` (`--active` for the keyboard row) with `.q-avatar--sm` / `.q-pop__mark` / icon,
`.q-pop__text` (typed part in `.q-pop__match`), `.q-pop__cmd` + `.q-pop__hint` for commands,
`.q-pop__sep`, `.q-pop__empty`. Card menu = `.q-pop.q-menu`.

**Tooltip** any element with `data-tip="…"`; shows on hover and keyboard focus. On touch set `data-tip-open`
on long-press and remove it about 1.5 s later. `data-tip-side="end"` near the right edge, `"below"` in the header.

**Avatar** `span.q-avatar.q-avatar--xs|sm|md|lg` with `style="--c:{person.color}"` and the initial, or an
`img` inside. `.q-avatar--add` is the dashed "new" circle.

**Who are you?** `.q-scrim` › `.q-sheet` › `.q-sheet__head` (`h2.q-sheet__title`, optional
`button.q-sheet__close`), `p.q-sheet__sub`, `ul.q-people` › `button.q-person` (`--me`, `--new`) ›
`.q-avatar--lg` + `.q-person__name`. New person / own profile: `form.q-newperson` › `button.q-photo`
(› avatar, optional `.q-photo__edit`), `input.q-input`, `p.q-newperson__note`; then `.q-sheet__actions`.
Bottom sheet on phones.

**Toast** `.q-toast` › `.q-toast__text` + `button.q-toast__action`; add `--leave` to dismiss.

**Markdown** `.md` around the rendered HTML. Task items need `class="md-task"` on the `li` (and
`md-task--done`). For the editor put `md md--editor` on the content element and give each line
(`.cm-line` or `.md-line`) one of `md-h1 md-h2 md-h3 md-li md-ol md-task md-quote md-pre`; inline spans
`md-strong md-em md-del md-code md-link`; Markdown marks shown on the caret line go in `span.md-mark`;
`md--empty` + `data-placeholder` for the empty state. Mentions: `span.q-mention` (`--me` for the reader).

**Home** `main.q-home` › `.q-home__top` (`.q-home__brand`, `.q-home__tools` › `.q-lang` + theme button), `h1.q-home__title`, `p.q-home__lead`,
`form.q-home__new` (`input.q-input` + `button.q-btn.q-btn--primary`), `p.q-home__note`, `p.q-home__error`,
`section.q-lists` › `h2.q-lists__label`, `a.q-lists__item` › `.q-lists__name`, `.q-lists__when`, `IconArrowRight`.

## Motion and sound

| Moment | Visual | Sound |
|---|---|---|
| Card picked up (mouse: after ~4 px of movement; touch: after the 350 ms hold) | Original gets `.q-card--ghost`. A copy goes in `<div class="q-drag" style="width:…; transform:translate3d(x,y,0)">` as `.q-card--dragging`: it lifts, tilts 1.4° and grows 2.5 %. Add `.q-dragging` to `<html>`. | `pick` |
| Held over a board / tab / card | `.q-board--drop`, `.q-tab--drop`, or `.q-card--drop-nest` + `.q-card__nest-hint` on the target; `.q-card--over` on the copy (it straightens). | none |
| Dropped on a board | Remove the copy, show the card in place with `.q-card--settle` (260 ms). | `drop` |
| Dropped on a card | Same, the new child gets `.q-card--settle`. | `nest` |
| Dropped nowhere | Move the copy back with a 200 ms transform transition, then remove it. | none |
| Arrow: sent to the other board (desktop) | FLIP: measure the card, move it in the data, measure again, set `transform: translate(dx,dy)` with no transition, then add `.q-card--travel` and clear the transform. It glides across in 340 ms, lifted, and lands. | `send` at the start |
| Arrow on a phone | `.q-card--leave-right` on the card (slides towards the tabs, 240 ms), then remove it; `.q-tab--bump` on the other tab. | `send` |
| Added, arrived from elsewhere, or restored | `.q-card--enter` | none |
| Deleted | `.q-card--leave` (180 ms), then remove; show `.q-toast`. | none |
| Undo pressed | Card returns with `.q-card--enter`; toast gets `--leave`. | `undo` |
| Open / close a card | Swap `.md--clamp` ↔ full, toggle `.q-card--open`; the chevron turns by CSS. | none |
| Phone: switch board | Change `data-board`; the incoming board slides in 14 px from its side. | none |

Sounds are a wooden token on a table: `pick` a light lift (≈50 ms), `drop` a soft low thunk (≈110 ms),
`send` a short slide that stops (≈160 ms), `nest` a brighter wood-on-wood clack (≈80 ms), `undo` the slide
in reverse (≈130 ms). Peaks sit around −12 dBFS; pitch and level vary slightly each time. Call
`initSound()` once at start-up; nothing is created until the reader's first tap or key press. The mute
choice is kept under `szq:muted`.
