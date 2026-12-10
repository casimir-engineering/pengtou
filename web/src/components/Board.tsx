import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Board as BoardId } from '../types';
import { langAttr, t } from '../lib/i18n';
import { boardTree } from '../lib/order';
import { getItem, setItem } from '../lib/local';
import { IconArchive, IconChevronDown } from '../icons';
import { useList } from './context';
import { Card } from './Card';
import { Composer } from './Composer';

export function Board({ board, renaming, setRenaming }: { board: BoardId; renaming: boolean; setRenaming: (on: boolean) => void }) {
  const { store, state, dropTarget, boardName, boardVars } = useList();
  const open = boardTree(state.subjects, board);
  const archived = boardTree(state.subjects, board, true);
  const archiveKey = `archive:${state.list.key}:${board}`;
  const [showArchive, setShowArchive] = useState(() => getItem<boolean>(archiveKey, false));
  const input = useRef<HTMLInputElement>(null);
  const drop = dropTarget && dropTarget.kind === 'board' && dropTarget.board === board;
  const titleId = 'q-board-' + board;
  const name = boardName(board);
  const custom = state.list.boards?.[board]?.name || '';

  const done = useRef(false);
  useLayoutEffect(() => {
    done.current = false;
    if (renaming) {
      input.current?.focus();
      input.current?.select();
    }
  }, [renaming]);

  const finish = (save: boolean) => {
    if (!renaming || done.current || !input.current) return;
    done.current = true;
    const v = input.current.value.replace(/\s+/g, ' ').trim();
    setRenaming(false);
    if (save && v !== custom && !(v === name && !custom)) store.renameBoard(board, v || null);
  };

  return (
    <section
      class={`q-board q-board--${board}` + (drop ? ' q-board--drop' : '')}
      aria-labelledby={titleId}
      data-drop={'board:' + board}
    >
      <header class={'q-board__head' + (renaming ? ' q-board__head--renaming' : '')}>
        {renaming ? (
          <input
            ref={input}
            class="q-board__title-input"
            defaultValue={name}
            maxLength={40}
            aria-label={t('board.nameLabel')}
            enterkeyhint="done"
            onKeyDown={(e) => {
              if (e.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter') finish(true);
              if (e.key === 'Escape') finish(false);
            }}
            onBlur={() => finish(true)}
          />
        ) : (
          <h2 class="q-board__title" id={titleId}>
            <button
              type="button"
              class="q-board__title-btn"
              data-tip={t('board.rename')}
              data-tip-side="below"
              onClick={() => setRenaming(true)}
            >
              <span lang={langAttr(name)}>{name}</span>
            </button>
          </h2>
        )}
        <span class="q-board__count">{open.length}</span>
      </header>
      <Composer board={board} />
      {open.length > 0 && (
        <ol class="q-board__list">
          {open.map((n) => (
            <Card key={n.subject.id} subject={n.subject} children={n.children} />
          ))}
        </ol>
      )}
      {open.length === 0 && (
        <p class="q-empty">{t(board === 'next' ? 'board.emptyNext' : 'board.emptyBacklog', boardVars)}</p>
      )}
      {archived.length > 0 && (
        <div class="q-archive">
          <button
            type="button"
            class="q-archive__toggle"
            aria-expanded={showArchive}
            onClick={() => {
              setShowArchive(!showArchive);
              setItem(archiveKey, !showArchive);
            }}
          >
            <IconArchive />
            <span>{t('board.archive')}</span>
            <span class="q-archive__count">{archived.length}</span>
            <IconChevronDown />
          </button>
          {showArchive && (
            <ol class="q-board__list">
              {archived.map((n) => (
                <Card key={n.subject.id} subject={n.subject} children={n.children} archived />
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
