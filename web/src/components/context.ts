import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { Board, Lang, ListState, Subject } from '../types';
import type { ListStore } from '../lib/store';
import type { DropTarget } from '../lib/dnd';

export interface ListCtxValue {
  store: ListStore;
  state: ListState;
  lang: Lang;
  /** Resolves with the person id once the reader has said who they are (asks if needed). */
  requireMe: () => Promise<string | null>;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  /** Two boards side by side (≥ 760 px) rather than one board and the index tabs. */
  wide: boolean;
  dragId: string | null;
  dropTarget: DropTarget | null;
  settleId: string | null;
  /** A card was sent to this board from a phone: its tab bumps. */
  bump: (b: Board) => void;
}

export const ListCtx = createContext<ListCtxValue>(null as any);
export const useList = () => useContext(ListCtx);

/** What the reader sees for a subject: their language when a translation exists. */
export function displayed(s: Subject, lang: string, showOriginal: boolean) {
  const foreign = !!s.lang && s.lang !== lang && !!s.tr;
  const useTr = foreign && !showOriginal;
  return {
    foreign,
    /** lang attribute when the text shown is not in the reader's language */
    lang: !useTr && s.lang && s.lang !== lang ? (s.lang === 'zh' ? 'zh-CN' : 'en') : undefined,
    title: useTr && s.tr!.title ? s.tr!.title : s.title,
    description: useTr && (s.tr!.description || !s.description) ? s.tr!.description : s.description,
  };
}
