import type { Board as BoardId } from '../types';
import { t } from '../lib/i18n';
import { boardTree } from '../lib/order';
import { useList } from './context';
import { Card } from './Card';
import { Composer } from './Composer';

export function Board({ board }: { board: BoardId }) {
  const { state, dropTarget } = useList();
  const tree = boardTree(state.subjects, board);
  const open = tree.filter((n) => !n.subject.discussed);
  const done = tree.filter((n) => n.subject.discussed);
  const drop = dropTarget && dropTarget.kind === 'board' && dropTarget.board === board;
  const titleId = 'q-board-' + board;
  return (
    <section
      class={`q-board q-board--${board}` + (drop ? ' q-board--drop' : '')}
      aria-labelledby={titleId}
      data-drop={'board:' + board}
    >
      <header class="q-board__head">
        <h2 class="q-board__title" id={titleId}>
          {t(board === 'next' ? 'board.next' : 'board.backlog')}
        </h2>
        <span class="q-board__count">{tree.length}</span>
      </header>
      <Composer board={board} />
      {open.length > 0 && (
        <ol class="q-board__list">
          {open.map((n) => (
            <Card key={n.subject.id} subject={n.subject} children={n.children} />
          ))}
        </ol>
      )}
      {done.length > 0 && (
        <>
          <div class="q-board__divider">{t('board.discussed')}</div>
          <ol class="q-board__list" style={{ marginTop: '8px' }}>
            {done.map((n) => (
              <Card key={n.subject.id} subject={n.subject} children={n.children} />
            ))}
          </ol>
        </>
      )}
      {tree.length === 0 && <p class="q-empty">{t(board === 'next' ? 'board.emptyNext' : 'board.emptyBacklog')}</p>}
    </section>
  );
}
