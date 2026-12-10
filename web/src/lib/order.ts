import type { Board, Subject } from '../types';

function cmp(a: Subject, b: Subject): number {
  if (a.priority !== b.priority) return b.priority - a.priority;
  return b.updatedAt - a.updatedAt;
}

export interface Node {
  subject: Subject;
  children: Subject[];
}

/**
 * What a board shows, in default order, children under their parent. discussed = false: the board;
 * true: its Discussed list. A discussed parent takes all its children along; a sub-subject discussed
 * alone shows in that list on its own (and goes back under its parent on restore).
 */
/** A board's open subjects; with `discussed`, everything talked about, whichever board it came from. */
export function boardTree(subjects: Subject[], board: Board, discussed = false): Node[] {
  const byId = new Map(subjects.map((s) => [s.id, s]));
  const parentOf = (s: Subject) => {
    const p = s.parentId ? byId.get(s.parentId) : undefined;
    return p && !p.parentId ? p : undefined;
  };
  const kids = new Map<string, Subject[]>();
  const top: Subject[] = [];
  for (const s of subjects) {
    const p = parentOf(s);
    const home = p ? p.board : s.board;
    if (!discussed && home !== board) continue;
    if (!discussed) {
      if (s.discussed || (p && p.discussed)) continue;
      if (p) kids.set(p.id, [...(kids.get(p.id) || []), s]);
      else top.push(s);
    } else {
      if (p && p.discussed) kids.set(p.id, [...(kids.get(p.id) || []), s]);
      else if (s.discussed) top.push(s);
    }
  }
  top.sort(cmp);
  return top.map((s) => ({ subject: s, children: (kids.get(s.id) || []).sort(cmp) }));
}

export function childrenOf(subjects: Subject[], id: string): Subject[] {
  return subjects.filter((s) => s.parentId === id);
}
