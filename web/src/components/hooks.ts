import { useEffect, useState } from 'preact/hooks';
import type { RefObject } from 'preact';

/** Close a popover on a click/tap outside of it or on Escape. */
export function useDismiss(refs: RefObject<HTMLElement>[], open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const down = (e: Event) => {
      if (!refs.some((r) => r.current && r.current.contains(e.target as Node))) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
}

export function useMedia(query: string): boolean {
  const get = () => (typeof matchMedia === 'function' ? matchMedia(query).matches : false);
  const [v, setV] = useState(get);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const m = matchMedia(query);
    const f = () => setV(m.matches);
    if (m.addEventListener) m.addEventListener('change', f);
    else m.addListener(f); // Safari < 14
    f();
    return () => {
      if (m.removeEventListener) m.removeEventListener('change', f);
      else m.removeListener(f);
    };
  }, [query]);
  return v;
}
