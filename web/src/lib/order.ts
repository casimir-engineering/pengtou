import type { Board, Subject } from '../types';

function cmp(a: Subject, b: Subject): number {
  if (a.discussed !== b.discussed) return a.discussed ? 1 : -1;
  if (a.priority !== b.priority) return b.priority - a.priority;
  return b.updatedAt - a.updatedAt;
}

export interface Node {
  subject: Subject;
  children: Subject[];
}

/** Top-level subjects of a board in default order, each with its children in the same order. */
export function boardTree(subjects: Subject[], board: Board): Node[] {
  const byId = new Map(subjects.map((s) => [s.id, s]));
  const kids = new Map<string, Subject[]>();
  const top: Subject[] = [];
  for (const s of subjects) {
    const parent = s.parentId ? byId.get(s.parentId) : undefined;
    if (parent && !parent.parentId) {
      if (parent.board !== board) continue;
      const arr = kids.get(parent.id) || [];
      arr.push(s);
      kids.set(parent.id, arr);
    } else if (s.board === board) {
      top.push(s);
    }
  }
  top.sort(cmp);
  return top.map((s) => ({ subject: s, children: (kids.get(s.id) || []).sort(cmp) }));
}

export function childrenOf(subjects: Subject[], id: string): Subject[] {
  return subjects.filter((s) => s.parentId === id);
}
