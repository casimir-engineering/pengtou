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
 * What a board shows, in default order, children under their parent. archived = false: the board;
 * true: its archive. `discussed` means archived. An archived parent takes all its children along; a
 * sub-subject archived alone shows in the archive on its own (and goes back under its parent on restore).
 */
export function boardTree(subjects: Subject[], board: Board, archived = false): Node[] {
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
    if (home !== board) continue;
    if (!archived) {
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
