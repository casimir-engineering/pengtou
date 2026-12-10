import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Subject } from '../types';
import { langAttr, t } from '../lib/i18n';
import { pressStart } from '../lib/dnd';
import { play } from '../sound';
import { excerptMarkdown, firstImage, previewMarkdown, toggleTask } from '../lib/markdown';
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconChevronDown,
  IconDots,
  IconNest,
  IconPencil,
  IconStar,
  IconTrash,
  IconRestore,
  IconUnnest,
} from '../icons';
import { displayed, useList } from './context';
import { Avatar } from './Avatar';
import { sourceOffset, textAround, titleOffset } from '../lib/caret';
import { InlineText, Markdown, MarkdownPreview } from './Markdown';
import { PrioMark, PrioRow, prioLabel } from './Prio';
import { useDismiss } from './hooks';
import { useEditorModule } from './LazyEditor';
import { Conclusion } from './Conclusion';
import type { MdEditorApi } from '../editor/MdEditor';
import { Match, Pop as Suggest } from './Pop';
import { matchPeople, tokenAt } from '../lib/suggest';
import { backCloses, closeOnBack } from '../lib/back';

type Pop = null | { kind: 'prio' | 'menu'; style: Record<string, string>; up: boolean };

/** Glide a card from where it was to where it is now (it has just changed board). */
function travel(id: string, from: DOMRect) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const el = document.querySelector(`.q-card[data-id="${id}"]`) as HTMLElement | null;
      if (!el) return;
      const to = el.getBoundingClientRect();
      el.style.transition = 'none';
      el.style.transform = `translate(${from.left - to.left}px, ${from.top - to.top}px)`;
      void el.offsetWidth;
      el.style.transition = '';
      el.classList.add('q-card--travel');
      el.style.transform = '';
      setTimeout(() => el.classList.remove('q-card--travel'), 380);
    }),
  );
}

/** The title field is as tall as its text, so a long title shows whole while it is edited. */
function fitTitle(el: HTMLTextAreaElement) {
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 'px';
}

const CARD_CONTROLS = 'button, a, input, textarea, select, label, [contenteditable], .cm-editor, .q-pop';

export function Card({
  subject: s,
  children = [],
  child,
  done,
}: {
  subject: Subject;
  children?: Subject[];
  child?: boolean;
  /** Shown in the board's Discussed list (itself discussed, or under a discussed parent). */
  done?: boolean;
}) {
  const ctx = useList();
  const { store, state, lang, editingId, setEditingId, wide } = ctx;
  const [open, setOpen] = useState(false);
  const [original, setOriginal] = useState(false);
  const [pop, setPop] = useState<Pop>(null);
  const [tipOpen, setTipOpen] = useState(false);
  const [anim, setAnim] = useState<string | null>(() => (store.isNew(s.id) ? 'q-card--enter' : null));
  const el = useRef<HTMLLIElement>(null);
  const prioBtn = useRef<HTMLButtonElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const editorApi = useRef<MdEditorApi | null>(null);
  const tipTimer = useRef<number>();
  const longPressed = useRef(false);
  const editFromText = useRef(false);
  const editFromTitle = useRef(false);
  /** Where in the title or the description the click that started the edit landed. */
  const caretAt = useRef<number | null>(null);
  useDismiss([popRef, prioBtn, menuBtn], !!pop, () => setPop(null));

  const editing = editingId === s.id;
  const editor = useEditorModule(editing);
  const view = displayed(s, lang, original);
  const author = store.person(s.authorId);
  const toNext = s.board === 'backlog';
  const description = view.description;
  const thumb = !open && description ? firstImage(description) : null;
  const excerpt = !open && description ? previewMarkdown(description) : '';
  const isOpen = open || editing;

  const editingNow = useRef(editing);
  editingNow.current = editing;
  // On a phone, back folds the card (and ends its editing) instead of leaving the list.
  useEffect(() => {
    if (!isOpen || !backCloses()) return;
    return closeOnBack(() => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      if (editingNow.current) setEditingId(null);
      setOpen(false);
    });
  }, [isOpen]);
  // closed discussed cards show what was decided at a glance
  const outcome = !isOpen && done && view.conclusion.trim() ? excerptMarkdown(view.conclusion.trim().split('\n')[0]).replace(/\\([.)])/g, '$1').slice(0, 160) : '';

  useEffect(() => {
    if (!anim) return;
    const id = setTimeout(() => setAnim(null), anim === 'q-card--enter' ? 300 : 260);
    return () => clearTimeout(id);
  }, [anim]);
  useEffect(() => {
    if (ctx.settleId === s.id) setAnim('q-card--settle');
  }, [ctx.settleId]);
  useLayoutEffect(() => {
    if (!editing) {
      editFromTitle.current = false;
      return;
    }
    if (titleRef.current) fitTitle(titleRef.current);
    if (!editFromText.current) {
      const input = titleRef.current;
      input?.focus();
      // from a click on the title: the caret goes where the click was (past the last letter: the end)
      if (input && editFromTitle.current) {
        const at = caretAt.current ?? input.value.length;
        input.setSelectionRange(at, at);
      }
      caretAt.current = null;
      return;
    }
    // the edit started with a click in the description: the caret goes there once the editor is in
    editFromText.current = false;
    let tries = 0;
    let timer = 0;
    const at = caretAt.current;
    caretAt.current = null;
    const focus = () => {
      if (editorApi.current) editorApi.current.focus(at ?? true);
      else if (tries++ < 80) timer = window.setTimeout(focus, 25);
    };
    focus();
    return () => clearTimeout(timer);
  }, [editing]);

  /** A click in the description (or its empty prompt) edits it in place; selecting text does not. */
  const editText = (e: MouseEvent) => {
    if ((e.target as Element).closest('a, input')) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && el.current?.contains(sel.anchorNode)) return;
    // the caret goes where the click was, in the text as it is written
    const box = (e.currentTarget as Element | null)?.matches?.('.q-card__desc') ? (e.currentTarget as Element) : null;
    const hit = box && !original && !view.foreign ? textAround(box, e.clientX, e.clientY) : null;
    caretAt.current = hit ? sourceOffset(s.description, hit.before, hit.after, (box!.textContent || '').length) : null;
    editFromText.current = true;
    setEditingId(s.id);
  };

  // A click outside the cards folds an open one (not while it is being edited, and not from the
  // header, a menu, a dialog or a message).
  useEffect(() => {
    if (!open || editing) return;
    const away = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t || !t.isConnected || t.closest('.q-card, .q-header, .q-tabs, .q-pop, .q-scrim, .q-toast, .q-drag, .q-face')) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;
      setOpen(false);
    };
    document.addEventListener('click', away);
    return () => document.removeEventListener('click', away);
  }, [open, editing]);

  const openPop = (kind: 'prio' | 'menu', btn: HTMLElement | null) => {
    if (pop?.kind === kind) return setPop(null);
    if (!btn || !el.current) return;
    const card = el.current;
    const r = btn.getBoundingClientRect();
    const up = r.bottom + 330 > window.innerHeight && r.top > 340;
    const style: Record<string, string> = {};
    if (up) style.bottom = card.clientHeight - btn.offsetTop + 4 + 'px';
    else style.top = btn.offsetTop + btn.offsetHeight + 4 + 'px';
    if (kind === 'prio') style.left = Math.max(0, btn.offsetLeft - 4) + 'px';
    else style.right = Math.max(4, card.clientWidth - (btn.offsetLeft + btn.offsetWidth)) + 'px';
    setPop({ kind, style, up });
  };

  const send = (board: 'next' | 'backlog' = toNext ? 'next' : 'backlog') => {
    setPop(null);
    play('send');
    if (!wide) {
      setAnim('q-card--leave-right');
      setTimeout(() => {
        store.patchSubject(s.id, { board });
        ctx.bump(board);
      }, 240);
      return;
    }
    const from = el.current?.getBoundingClientRect();
    store.patchSubject(s.id, { board });
    if (from) travel(s.id, from);
  };

  /** Off the board into its Discussed list (with undo), or back from it. */
  const discuss = (on: boolean) => {
    setPop(null);
    if (editing) setEditingId(null);
    play(on ? 'drop' : 'send');
    if (!on) return store.setDiscussed(s.id, false);
    setAnim('q-card--leave');
    setTimeout(() => store.setDiscussed(s.id, true, () => play('undo')), 180);
  };

  const remove = () => {
    setPop(null);
    if (editing) setEditingId(null);
    setAnim('q-card--leave');
    setTimeout(() => store.deleteSubject(s.id, () => play('undo')), 180);
  };

  const cls = [
    'q-card',
    child && 'q-card--child',
    isOpen && 'q-card--open',
    editing && 'q-card--editing',
    done && 'q-card--discussed',
    ctx.dragId === s.id && 'q-card--ghost',
    ctx.dropTarget?.kind === 'card' && ctx.dropTarget.id === s.id && 'q-card--drop-nest',
    anim,
  ]
    .filter(Boolean)
    .join(' ');

  const toNextLabel = t('card.toNext', ctx.boardVars);
  const toBacklogLabel = t('card.toBacklog', ctx.boardVars);
  // Backlog cards: → to the next board. Next cards: ✓ talked about it.
  const primaryLabel = toNext ? toNextLabel : t('card.done');
  const restoreLabel = t('card.restoreTip', { board: ctx.boardName(s.board) });
  const restorable = done && s.discussed;

  // people offered while an @name is being typed in the title
  const [at, setAt] = useState<{ start: number; query: string; active: number; left: number; top: number } | null>(null);
  const atPeople = at ? matchPeople(state.people, at.query) : [];
  const refreshAt = () => {
    const f = titleRef.current;
    if (!f) return setAt(null);
    const tok = tokenAt(f.value, f.selectionStart ?? f.value.length);
    if (!tok || tok.kind !== '@' || !matchPeople(state.people, tok.query).length) return setAt(null);
    setAt({ start: tok.start, query: tok.query, active: 0, left: f.offsetLeft, top: f.offsetTop + f.offsetHeight + 4 });
  };
  const pickAt = (id: string) => {
    const f = titleRef.current;
    const p = state.people.find((x) => x.id === id);
    if (!f || !p || !at) return;
    f.setRangeText('@' + p.name + ' ', at.start, f.selectionStart ?? f.value.length, 'end');
    fitTitle(f);
    setAt(null);
  };

  return (
    <li
      class={cls}
      ref={el}
      data-id={s.id}
      data-drop={editing || done ? undefined : 'card:' + s.id}
      onPointerDown={(e) => !editing && el.current && pressStart(e as PointerEvent, s.id, el.current)}
      onClick={(e) => {
        // A click anywhere on a closed card opens it; controls, links and its sub-subjects keep their own clicks.
        const target = e.target as Element;
        if (target.closest(CARD_CONTROLS) || target.closest('.q-card') !== el.current) return;
        // The empty margin left of the text opens the card, or folds it (ending any editing).
        const text = el.current?.querySelector(':scope > .q-card__title, :scope > .q-card__title-input');
        if (text && (e as MouseEvent).clientX < text.getBoundingClientRect().left) {
          if (editing) {
            (document.activeElement as HTMLElement | null)?.blur?.();
            setEditingId(null);
          }
          return setOpen(!isOpen);
        }
        if (editing) return;
        // a click that ends a text selection is not a click on the card
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && el.current?.contains(sel.anchorNode)) return;
        if (!open) {
          // One click opens the card and, on its title or its text, starts writing right there.
          setOpen(true);
          const me = e as MouseEvent;
          const closedTitle = target.closest('.q-card__title');
          const preview = target.closest('.md--preview');
          if (closedTitle) {
            const hit = view.foreign ? null : textAround(closedTitle, me.clientX, me.clientY);
            caretAt.current = hit ? titleOffset(s.title, hit.before, hit.after) : null;
            editFromTitle.current = true;
            setEditingId(s.id);
          } else if (preview) {
            const hit = view.foreign ? null : textAround(preview, me.clientX, me.clientY);
            // the preview is the start of the text, so the click is about as far in as it looks
            caretAt.current = hit ? sourceOffset(s.description, hit.before, hit.after, s.description.length) : null;
            editFromText.current = true;
            setEditingId(s.id);
          }
          return;
        }
        // Open: a click anywhere in the title area (the top of the card, down to the line under the
        // title) edits the title. The card folds from its arrow, or with a click outside the cards.
        const title = el.current?.querySelector(':scope > .q-card__title');
        if (title && !target.closest('a') && (e as MouseEvent).clientY <= title.getBoundingClientRect().bottom + 10) {
          const me = e as MouseEvent;
          const hit = view.foreign ? null : textAround(title, me.clientX, me.clientY);
          caretAt.current = hit ? titleOffset(s.title, hit.before, hit.after) : null;
          editFromTitle.current = true;
          setEditingId(s.id);
        }
      }}
    >
      <button
        type="button"
        ref={prioBtn}
        class={'q-prio' + (s.priority ? '' : ' q-prio--none')}
        aria-haspopup="true"
        aria-expanded={pop?.kind === 'prio'}
        aria-label={prioLabel(s.priority)}
        onClick={() => openPop('prio', prioBtn.current)}
      >
        {s.priority ? <PrioMark value={s.priority} /> : <IconStar />}
      </button>

      {editing ? (
        <textarea
          ref={titleRef}
          rows={1}
          onInput={(e) => {
            fitTitle(e.target as HTMLTextAreaElement);
            refreshAt();
          }}
          onClick={refreshAt}
          onKeyUp={(e) => (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') && !(at && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) && refreshAt()}
          onBlur={() => setAt(null)}
          class="q-card__title-input"
          defaultValue={s.title}
          aria-label={t('card.subject')}
          maxLength={200}
          lang={langAttr(s.title, s.lang)}
          onKeyDown={(e) => {
            if (e.isComposing || e.keyCode === 229) return;
            if (at && atPeople.length) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const d = e.key === 'ArrowDown' ? 1 : -1;
                return setAt({ ...at, active: (at.active + d + atPeople.length) % atPeople.length });
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault();
                return pickAt(atPeople[Math.min(at.active, atPeople.length - 1)].id);
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                return setAt(null);
              }
            }
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              // leaving the field saves it, while it is still there to be read
              titleRef.current?.blur();
              setEditingId(null);
            } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
              e.preventDefault();
              editorApi.current?.focus();
            } else if (e.key === 'Escape') {
              titleRef.current?.blur();
              setEditingId(null);
            }
          }}
        />
      ) : (
        <h3
          class="q-card__title"
          lang={view.lang}
        >
          <InlineText text={view.title} people={state.people} me={store.me} />
        </h3>
      )}

      {editing && at && atPeople.length > 0 && (
        <Suggest
          rows={atPeople.map((p) => ({
            key: p.id,
            content: (
              <>
                <Avatar person={p} size="sm" />
                <Match text={p.name} query={at.query} lang={langAttr(p.name)} />
              </>
            ),
          }))}
          active={Math.min(at.active, atPeople.length - 1)}
          onPick={pickAt}
          style={{ left: at.left + 'px', top: at.top + 'px' }}
        />
      )}

      <div class="q-card__actions">
        {!editing && (
          <>
            {toNext && !done && (
              <button
                type="button"
                class="q-iconbtn q-card__discuss"
                aria-label={t('card.markDiscussed')}
                data-tip={t('card.markDiscussed')}
                onClick={() => discuss(true)}
              >
                <IconCheck />
              </button>
            )}
          </>
        )}
        <button
          type="button"
          ref={menuBtn}
          class="q-iconbtn q-card__menu"
          aria-haspopup="menu"
          aria-expanded={pop?.kind === 'menu'}
          aria-label={t('card.actions')}
          onClick={() => openPop('menu', menuBtn.current)}
        >
          <IconDots />
        </button>
        {restorable && (
          <button
            type="button"
            class="q-iconbtn q-card__restore"
            aria-label={restoreLabel}
            data-tip={restoreLabel}
            data-tip-side="end"
            onClick={() => discuss(false)}
          >
            <IconRestore />
          </button>
        )}
        {!editing && !done && (
          <button
            type="button"
            class="q-iconbtn q-card__send"
            aria-label={primaryLabel}
            data-tip={primaryLabel}
            data-tip-side="end"
            data-tip-open={tipOpen ? '' : undefined}
            onPointerDown={(e) => {
              longPressed.current = false;
              if (e.pointerType !== 'touch') return;
              clearTimeout(tipTimer.current);
              tipTimer.current = window.setTimeout(() => {
                longPressed.current = true;
                setTipOpen(true);
                tipTimer.current = window.setTimeout(() => setTipOpen(false), 1500);
              }, 450);
            }}
            onPointerUp={() => {
              if (!longPressed.current) clearTimeout(tipTimer.current);
            }}
            onPointerCancel={() => clearTimeout(tipTimer.current)}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() => {
              if (longPressed.current) {
                longPressed.current = false;
                return;
              }
              if (toNext) send('next');
              else discuss(true);
            }}
          >
            {toNext ? <IconArrowRight /> : <IconCheck />}
          </button>
        )}
      </div>

      {editing || description || isOpen || outcome ? (
        <div class="q-card__body">
          {editing ? (
            editor ? (
              <editor.CardEditor subject={s} titleRef={titleRef} apiRef={editorApi} titleFirst={editFromTitle.current} onClose={() => setEditingId(null)} />
            ) : (
              <div class="q-editor" />
            )
          ) : open ? (
            description ? (
              <div class="q-card__desc" data-nodrag="" onClick={(e) => editText(e as MouseEvent)}>
                <Markdown
                  text={description}
                  people={state.people}
                  me={store.me}
                  lang={view.lang}
                  nodrag
                  onToggleTask={(i) => store.patchSubject(s.id, { description: toggleTask(s.description, i) })}
                />
              </div>
            ) : (
              <button type="button" class="q-conclusion__prompt q-card__desc-prompt" onClick={(e) => editText(e as MouseEvent)}>
                {t('card.descPrompt')}
              </button>
            )
          ) : excerpt ? (
            <MarkdownPreview text={excerpt} people={state.people} me={store.me} lang={view.lang} />
          ) : null}
          {thumb && <img class="q-card__thumb" src={thumb} alt="" loading="lazy" decoding="async" />}
          {outcome && (
            <div class="q-card__outcome" lang={view.lang}>
              <IconCheck class="q-icon--sm" />
              <span class="q-card__outcome-text">{outcome}</span>
            </div>
          )}
          {isOpen && <Conclusion subject={s} shown={view.conclusion} lang={view.lang} />}
        </div>
      ) : null}

      {!editing && (
        <div class="q-card__foot">
          <span class="q-card__by" data-person={author?.id}>
            <Avatar person={author} size="xs" />
            <span class="q-card__by-name" lang={author ? langAttr(author.name) : undefined}>
              {author?.name}
            </span>
          </span>
          {children.length > 0 && (
            <span
              class="q-card__subs"
              aria-label={children.length === 1 ? t('card.sub.one') : t('card.sub.many', { n: children.length })}
            >
              <IconNest class="q-icon--sm" />
              {children.length}
            </span>
          )}
          {open && view.foreign && (
            <span class="q-card__tr">
              {original ? t('card.original') : t('card.translated')}{' '}
              <button type="button" class="q-link" onClick={() => setOriginal(!original)}>
                {original ? t('card.showTranslation') : t('card.showOriginal')}
              </button>
            </span>
          )}
        </div>
      )}

      {!editing ? (
        <button
          type="button"
          class="q-iconbtn q-card__more"
          aria-expanded={open}
          aria-label={open ? t('card.less') : t('card.more')}
          onClick={() => setOpen(!open)}
        >
          <IconChevronDown />
        </button>
      ) : null}

      {children.length > 0 && (
        <ol class="q-card__children">
          {children.map((c) => (
            <Card key={c.id} subject={c} child done={done} />
          ))}
        </ol>
      )}

      {ctx.dropTarget?.kind === 'card' && ctx.dropTarget.id === s.id && (
        <div class="q-card__nest-hint">
          <IconNest class="q-icon--sm" />
          {t('card.nestHint')}
        </div>
      )}

      {pop?.kind === 'prio' && (
        <div class={'q-pop q-prio-menu' + (pop.up ? ' q-pop--up' : '')} ref={popRef} style={pop.style}>
          <PrioRow
            value={s.priority}
            onChange={(p) => {
              setPop(null);
              if (p !== s.priority) store.patchSubject(s.id, { priority: p });
            }}
          />
        </div>
      )}
      {pop?.kind === 'menu' && (
        <div class={'q-pop q-menu' + (pop.up ? ' q-pop--up' : '')} role="menu" ref={popRef} style={pop.style}>
          <PrioRow
            value={s.priority}
            onChange={(p) => {
              setPop(null);
              if (p !== s.priority) store.patchSubject(s.id, { priority: p });
            }}
          />
          <div class="q-pop__sep" />
          {!editing && (
            <button
              type="button"
              role="menuitem"
              class="q-pop__item"
              onClick={() => {
                setPop(null);
                setEditingId(s.id);
              }}
            >
              <IconPencil />
              <span class="q-pop__text">{t('card.edit')}</span>
            </button>
          )}
          {!done && (
            <button type="button" role="menuitem" class="q-pop__item" onClick={() => send(toNext ? 'next' : 'backlog')}>
              {toNext ? <IconArrowRight /> : <IconArrowLeft />}
              <span class="q-pop__text">{toNext ? toNextLabel : toBacklogLabel}</span>
            </button>
          )}
          {!done && (
            <button type="button" role="menuitem" class="q-pop__item" onClick={() => discuss(true)}>
              <IconCheck />
              <span class="q-pop__text">{t('card.markDiscussed')}</span>
            </button>
          )}
          {restorable && (
            <button type="button" role="menuitem" class="q-pop__item" onClick={() => discuss(false)}>
              <IconRestore />
              <span class="q-pop__text">{restoreLabel}</span>
            </button>
          )}
          {s.parentId && !done && (
            <button
              type="button"
              role="menuitem"
              class="q-pop__item"
              onClick={() => {
                setPop(null);
                play('drop');
                store.patchSubject(s.id, { parentId: null });
              }}
            >
              <IconUnnest />
              <span class="q-pop__text">{t('card.unnest')}</span>
            </button>
          )}
          <div class="q-pop__sep" />
          <button type="button" role="menuitem" class="q-pop__item" onClick={remove}>
            <IconTrash />
            <span class="q-pop__text">{t('card.delete')}</span>
          </button>
        </div>
      )}
    </li>
  );
}
