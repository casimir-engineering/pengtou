import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Board as BoardId } from '../types';
import { brandName } from '../brand';
import { t, useLang } from '../lib/i18n';
import { ListStore, useStore } from '../lib/store';
import { setDropHandler, isDragging, type DropTarget } from '../lib/dnd';
import { play } from '../sound';
import { getItem, setItem } from '../lib/local';
import { linkClick } from '../lib/router';
import { boardTree } from '../lib/order';
import { ListCtx, boardLabel, type ListCtxValue } from './context';
import { Board } from './Board';
import { Header, listTitle } from './Header';
import { WhoSheet } from './WhoSheet';
import { MentionBubble } from './MentionBubble';
import { CropSheet } from './CropSheet';
import { SearchBar, SearchResults } from './Search';
import { Card } from './Card';
import { Toast } from './Toast';
import { useMedia } from './hooks';
import { preloadEditor } from './LazyEditor';

type Tab = BoardId | 'discussed';
/** The phone's tabs, top to bottom; a swipe goes to the neighbour. */
const TABS: Tab[] = ['next', 'backlog', 'discussed'];

export function ListPage({ listKey }: { listKey: string }) {
  const lang = useLang();
  const store = useMemo(() => new ListStore(listKey), [listKey]);
  useStore(store);
  const [who, setWho] = useState<{ first: boolean } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const wide = useMedia('(min-width: 760px)');
  const [active, setActive] = useState<Tab>('next'); // a phone opens on what is up for discussion
  const [query, setQuery] = useState('');
  const [offline, setOffline] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [settleId, setSettleId] = useState<string | null>(null);
  const [bumped, setBumped] = useState<BoardId | null>(null);
  const [renamingBoard, setRenamingBoard] = useState<BoardId | null>(null);
  const waiters = useRef<((id: string | null) => void)[]>([]);
  const askedFirst = useRef(false);

  useEffect(() => {
    store.start();
    return () => store.stop();
  }, [store]);

  // first visit on this list: ask who they are
  useEffect(() => {
    if (store.status === 'ready' && !store.me && !askedFirst.current && !getItem('looked:' + listKey, false)) {
      askedFirst.current = true;
      setWho({ first: true });
    }
  }, [store.status]);

  useEffect(() => {
    if (store.online) return setOffline(false);
    const id = setTimeout(() => setOffline(true), 8000);
    return () => clearTimeout(id);
  }, [store.online]);

  useEffect(() => {
    const v = store.view;
    document.title = v ? listTitle(v.list, lang) + ' · ' + brandName(lang) : brandName(lang);
  }, [store.view?.list.name, store.view?.list.nameTr, lang]);

  useEffect(() => {
    // warm the editor code while the reader is looking at the list
    const id = setTimeout(() => preloadEditor(), 2500);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!settleId) return;
    const id = setTimeout(() => setSettleId(null), 300);
    return () => clearTimeout(id);
  }, [settleId]);

  useEffect(() => {
    if (!bumped) return;
    const id = setTimeout(() => setBumped(null), 450);
    return () => clearTimeout(id);
  }, [bumped]);

  const showBoard = (b: Tab) => {
    setActive(b);
  };

  useEffect(() => {
    setDropHandler({
      canDrop(id, tgt: DropTarget) {
        const s = store.subject(id);
        if (!s) return false;
        const parent = s.parentId ? store.subject(s.parentId) : undefined;
        // discussed itself, or shown under a discussed parent
        const done = s.discussed || !!parent?.discussed;
        const home = parent ? parent.board : s.board;
        if (tgt.kind === 'done') return !s.discussed;
        if (tgt.kind === 'card') {
          if (tgt.id === id) return false;
          const target = store.subject(tgt.id);
          if (!target || target.parentId === id) return false;
          if (!done && s.parentId && (s.parentId === tgt.id || s.parentId === target.parentId)) return false;
          return true;
        }
        return done || s.board !== tgt.board || !!s.parentId;
      },
      onDrop(id, tgt) {
        const s = store.subject(id);
        if (!s) return;
        const parent = s.parentId ? store.subject(s.parentId) : undefined;
        const done = s.discussed || !!parent?.discussed;
        if (tgt.kind === 'done') {
          // onto the Discussed row: talked about; it remembers the board it came from
          store.setDiscussed(id, true, () => play('undo'));
          play('drop');
        } else if (tgt.kind === 'card') {
          play('nest');
          store.patchSubject(id, { parentId: tgt.id, ...(s.discussed ? { discussed: false } : {}) });
        } else if (done) {
          // a discussed card dropped on a board goes back on it
          play('drop');
          store.patchSubject(id, { board: tgt.board, ...(s.parentId ? { parentId: null } : {}), ...(s.discussed ? { discussed: false } : {}) });
          if (tgt.kind === 'tab') setBumped(tgt.board);
        } else if (s.board !== tgt.board) {
          play('drop');
          store.patchSubject(id, { board: tgt.board });
          if (tgt.kind === 'tab') setBumped(tgt.board);
        } else if (s.parentId) {
          play('drop');
          store.patchSubject(id, { parentId: null });
        }
        setSettleId(id);
      },
      onDragChange: setDragId,
      onTargetChange: setDropTarget,
    });
    return () => setDropHandler(null);
  }, [store]);

  // swipe between boards on narrow screens
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const el = e.target as Element;
    if (wide || e.touches.length !== 1 || el.closest('input, .cm-editor, pre, .q-pop, .q-scrim')) return (swipe.current = null);
    swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || isDragging() || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - s.x;
    const dy = e.changedTouches[0].clientY - s.y;
    if (Date.now() - s.t > 700 || Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    const at = TABS.indexOf(active) + (dx < 0 ? 1 : -1);
    if (TABS[at]) showBoard(TABS[at]);
  };

  if (store.status === 'loading') return <div class="q-app" />;
  if (store.status === 'notfound') return <NotFound />;
  if (store.status === 'error' || !store.view)
    return (
      <main class="q-notfound">
        <p class="q-notfound__text">{t('load.failed')}</p>
        <button type="button" class="q-btn" onClick={() => location.reload()}>
          {t('load.retry')}
        </button>
      </main>
    );

  // until the reader has said who they are the server sends no subjects: show nothing but the question
  const locked = !!store.view.locked;
  const mustChoose = locked && !store.me;

  const requireMe = () => {
    if (store.me) return Promise.resolve(store.me);
    setWho({ first: false });
    return new Promise<string | null>((resolve) => waiters.current.push(resolve));
  };

  const closeWho = (id: string | null) => {
    if (!id && mustChoose) return; // nothing to see before saying who you are
    if (who?.first && !id) setItem('looked:' + listKey, true);
    setWho(null);
    const w = waiters.current;
    waiters.current = [];
    w.forEach((f) => f(id));
  };

  const ctx: ListCtxValue = {
    store,
    state: store.view,
    lang,
    requireMe,
    editingId,
    setEditingId,
    wide,
    dragId,
    dropTarget,
    settleId,
    bump: setBumped,
    boardName: (b) => boardLabel(store.view!.list, b, lang, t(b === 'next' ? 'board.next' : 'board.backlog')),
    boardVars: {
      backlog: boardLabel(store.view.list, 'backlog', lang, t('board.backlog')),
      next: boardLabel(store.view.list, 'next', lang, t('board.next')),
    },
  };
  const count = (b: BoardId) => boardTree(store.view!.subjects, b).length;
  const discussed = boardTree(store.view.subjects, 'next', true);
  const searching = query.trim().length > 0;

  return (
    <ListCtx.Provider value={ctx}>
      <div class="q-app">
        <Header onWho={() => setWho({ first: false })} offline={offline} />
        <main
          class={'q-boards' + (searching ? ' q-boards--search' : '')}
          data-board={active}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          {!locked && <SearchBar value={query} onChange={setQuery} />}
          {locked ? null : searching ? (
            <SearchResults query={query} />
          ) : (
            <>
              {(['backlog', 'next'] as BoardId[]).map((b) => (
                <Board key={b} board={b} renaming={renamingBoard === b} setRenaming={(on) => setRenamingBoard(on ? b : null)} />
              ))}
              {!wide && (
                <section class="q-board q-board--discussed" aria-label={t('board.discussed')}>
                  {discussed.length > 0 ? (
                    <ol class="q-board__list">
                      {discussed.map((n) => (
                        <Card key={n.subject.id} subject={n.subject} children={n.children} done />
                      ))}
                    </ol>
                  ) : (
                    <p class="q-empty">{t('board.emptyDiscussed')}</p>
                  )}
                </section>
              )}
            </>
          )}
        </main>
        <nav class="q-tabs" hidden={locked} role="tablist" aria-label={t('board.boards')}>
          {TABS.map((b) => (
            <button
              key={b}
              type="button"
              role="tab"
              aria-selected={!searching && active === b}
              data-board={b}
              data-drop={b === 'discussed' ? 'done:next' : 'tab:' + b}
              class={
                'q-tab' +
                (!searching && active === b ? ' q-tab--on' : '') +
                (b === 'discussed'
                  ? dropTarget?.kind === 'done'
                    ? ' q-tab--drop'
                    : ''
                  : (dropTarget?.kind === 'tab' && dropTarget.board === b ? ' q-tab--drop' : '') + (bumped === b ? ' q-tab--bump' : ''))
              }
              onClick={() => {
                if (searching) setQuery('');
                if (b !== 'discussed' && active === b && !searching) setRenamingBoard(b);
                else showBoard(b);
              }}
            >
              <span class="q-tab__in">
                <span class="q-tab__label">{b === 'discussed' ? t('board.discussed') : ctx.boardVars[b]}</span>
                <span class="q-tab__count">{b === 'discussed' ? discussed.length : count(b)}</span>
              </span>
            </button>
          ))}
        </nav>
        {mustChoose ? <WhoSheet key="first" first onDone={closeWho} /> : who && <WhoSheet first={who.first} onDone={closeWho} />}
        <MentionBubble />
        <CropSheet />
        <Toast />
      </div>
    </ListCtx.Provider>
  );
}

export function NotFound() {
  const lang = useLang();
  useEffect(() => {
    document.title = brandName(lang);
  }, [lang]);
  return (
    <main class="q-notfound">
      <h1 class="q-notfound__title">{t('nf.title')}</h1>
      <p class="q-notfound__text">{t('nf.body')}</p>
      <a class="q-btn" href="/" onClick={(e) => linkClick(e as MouseEvent, '/')}>
        {t('nf.home')}
      </a>
    </main>
  );
}
