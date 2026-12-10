import { useEffect, useState } from 'preact/hooks';

const subs = new Set<() => void>();

export function navigate(path: string, replace = false) {
  if (path === location.pathname) return;
  if (replace) history.replaceState(null, '', path);
  else history.pushState(null, '', path);
  subs.forEach((f) => f());
  window.scrollTo(0, 0);
}

window.addEventListener('popstate', () => subs.forEach((f) => f()));

export function usePath(): string {
  const [p, setP] = useState(location.pathname);
  useEffect(() => {
    const f = () => setP(location.pathname);
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  }, []);
  return p;
}

export type Route = { name: 'home' } | { name: 'list'; key: string } | { name: 'notfound' };

export function matchRoute(path: string): Route {
  if (path === '/' || path === '') return { name: 'home' };
  const m = /^\/q\/([a-z2-7]{6,64})\/?$/.exec(path);
  if (m) return { name: 'list', key: m[1] };
  return { name: 'notfound' };
}

/** Use on <a> clicks to keep navigation inside the app. */
export function linkClick(e: MouseEvent, path: string) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  navigate(path);
}
