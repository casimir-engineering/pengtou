import type { Person, Subject } from '../types';

/** The @word or /word being typed just before the caret, if any. */
export function tokenAt(text: string, caret: number): { kind: '@' | '/'; query: string; start: number } | null {
  const before = text.slice(0, caret);
  const m = /(^|[\s(（，,])([@/])([^\s@/]*)$/u.exec(before);
  if (!m) return null;
  const start = before.length - m[3].length - 1;
  return { kind: m[2] as '@' | '/', query: m[3], start };
}

export function matchPeople(people: Person[], q: string): Person[] {
  const s = q.toLowerCase();
  const starts = people.filter((p) => p.name.toLowerCase().startsWith(s));
  const has = people.filter((p) => !p.name.toLowerCase().startsWith(s) && p.name.toLowerCase().includes(s));
  return [...starts, ...has].slice(0, 8);
}

export function matchSubjects(subjects: Subject[], q: string, title: (s: Subject) => string): Subject[] {
  const s = q.trim().toLowerCase();
  const list = subjects.filter((x) => !x.id.startsWith('tmp_'));
  if (!s) return list.slice(0, 8);
  const score = (x: Subject) => {
    const a = title(x).toLowerCase();
    const b = x.title.toLowerCase();
    if (a.startsWith(s) || b.startsWith(s)) return 0;
    if (a.includes(s) || b.includes(s)) return 1;
    return 2;
  };
  return list
    .map((x) => [x, score(x)] as const)
    .filter(([, sc]) => sc < 2)
    .sort((a, b) => a[1] - b[1])
    .map(([x]) => x)
    .slice(0, 8);
}

export const COMMANDS = ['subtalk', 'backlog', 'next', 'p1', 'p2', 'p3', 'urgent'] as const;
export type Command = (typeof COMMANDS)[number];
