// Small wrapper around localStorage. Every key carries the app prefix; storage may be unavailable
// (private mode, some in-app browsers), so every access is guarded.
const PREFIX = 'szq:';

export function getItem<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function setItem(key: string, value: unknown): void {
  try {
    if (value === undefined || value === null) window.localStorage.removeItem(PREFIX + key);
    else window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or blocked */
  }
}

export interface RecentList {
  key: string;
  name: string;
  openedAt: number;
}

export function recentLists(): RecentList[] {
  const v = getItem<RecentList[]>('recent', []);
  return Array.isArray(v) ? v : [];
}

export function rememberList(key: string, name: string): void {
  const rest = recentLists().filter((r) => r.key !== key);
  rest.unshift({ key, name, openedAt: Date.now() });
  setItem('recent', rest.slice(0, 30));
}

export function forgetList(key: string): void {
  setItem('recent', recentLists().filter((r) => r.key !== key));
}

export function personFor(listKey: string): string | null {
  return getItem<string | null>('me:' + listKey, null);
}

export function setPersonFor(listKey: string, personId: string | null): void {
  setItem('me:' + listKey, personId);
}
