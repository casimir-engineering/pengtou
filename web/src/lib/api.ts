import type { Board, ListState, Person, Subject } from '../types';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

let actor: string | null = null;
export function setActor(personId: string | null) {
  actor = personId;
}

async function call<T>(method: string, path: string, body?: unknown, raw?: Blob): Promise<T> {
  const headers: Record<string, string> = {};
  if (actor) headers['X-Person'] = actor;
  let payload: BodyInit | undefined;
  if (raw) {
    payload = raw;
    headers['Content-Type'] = raw.type;
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }
  // Small writes are allowed to finish even if the page is closing or reloading.
  const keepalive = typeof payload === 'string' && payload.length < 30000;
  const res = await fetch(path, { method, headers, body: payload, credentials: 'same-origin', keepalive });
  if (res.status === 204) return undefined as T;
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* empty or non-JSON body */
  }
  if (!res.ok) throw new ApiError(res.status, data?.error || 'http_' + res.status, data?.message || '');
  return data as T;
}

const q = (key: string) => '/api/q/' + encodeURIComponent(key);

export const api = {
  createList: (name: string) => call<{ key: string; url: string }>('POST', '/api/lists', { name }),
  getList: (key: string) => call<ListState>('GET', q(key)),
  search: (key: string, text: string) =>
    call<{ results: { id: string; score: number }[] }>('GET', q(key) + '/search?q=' + encodeURIComponent(text)),
  renameList: (key: string, name: string) => call<ListState>('PATCH', q(key), { name }),
  renameBoard: (key: string, board: string, name: string | null) => call<ListState>('PATCH', q(key), { boards: { [board]: { name } } }),
  addPerson: (key: string, name: string, avatar?: string | null, photo?: string | null) =>
    call<{ person: Person }>('POST', q(key) + '/people', avatar ? { name, avatar, ...(photo ? { photo } : {}) } : { name }),
  updatePerson: (key: string, id: string, patch: { name?: string; avatar?: string | null; photo?: string | null }) =>
    call<{ person: Person }>('PATCH', q(key) + '/people/' + id, patch),
  addSubject: (
    key: string,
    s: { title: string; description?: string; board?: Board; priority?: number; parentId?: string | null },
  ) => call<{ subject: Subject }>('POST', q(key) + '/subjects', s),
  updateSubject: (key: string, id: string, patch: Partial<Subject>) =>
    call<{ subject: Subject }>('PATCH', q(key) + '/subjects/' + id, patch),
  deleteSubject: (key: string, id: string) => call<void>('DELETE', q(key) + '/subjects/' + id),
  upload: (key: string, blob: Blob) => call<{ url: string }>('POST', q(key) + '/files', undefined, blob),
  eventsUrl: (key: string) => q(key) + '/events?person=' + encodeURIComponent(actor || ''),
};

/** Fire-and-forget delete that survives the page closing (used to flush a pending delete). */
export function deleteOnUnload(key: string, id: string) {
  const headers: Record<string, string> = {};
  if (actor) headers['X-Person'] = actor;
  try {
    fetch(q(key) + '/subjects/' + id, { method: 'DELETE', headers, keepalive: true });
  } catch {
    /* nothing more we can do */
  }
}
