export type Board = 'backlog' | 'next';
export type Lang = 'en' | 'zh';

export interface Person {
  id: string;
  name: string;
  avatar: string | null;
  /** The whole picture the avatar was cut from, when it was chosen here. */
  photo?: string | null;
  color: string;
  createdAt: number;
}

export interface Subject {
  id: string;
  title: string;
  description: string;
  board: Board;
  priority: number;
  parentId: string | null;
  authorId: string | null;
  updatedBy: string | null;
  discussed: boolean;
  mentions: string[];
  lang: 'en' | 'zh' | '';
  /** What was decided (Markdown), '' when nothing yet. */
  conclusion: string;
  tr: { title: string; description: string; conclusion?: string | null } | null;
  createdAt: number;
  updatedAt: number;
}

export interface ListMeta {
  key: string;
  name: string;
  nameTr: string | null;
  lang: string;
  /** Board labels; name null = the default label in the reader's language. Missing on old servers. */
  boards?: Record<Board, { name: string | null; nameTr: string | null; lang: string }>;
  createdAt: number;
  updatedAt: number;
  rev: number;
}

export interface ListState {
  list: ListMeta;
  people: Person[];
  subjects: Subject[];
  /** The reader has not said who they are yet: the server has held the subjects back. */
  locked?: boolean;
}
