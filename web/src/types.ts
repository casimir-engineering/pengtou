export type Board = 'backlog' | 'next';
export type Lang = 'en' | 'zh';

export interface Person {
  id: string;
  name: string;
  avatar: string | null;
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
  tr: { title: string; description: string } | null;
  createdAt: number;
  updatedAt: number;
}

export interface ListMeta {
  key: string;
  name: string;
  nameTr: string | null;
  lang: string;
  createdAt: number;
  updatedAt: number;
  rev: number;
}

export interface ListState {
  list: ListMeta;
  people: Person[];
  subjects: Subject[];
}
