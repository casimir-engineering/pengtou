import { useEffect, useState } from 'preact/hooks';

export interface Toast {
  id: number;
  text: string;
  action?: string;
  onAction?: () => void;
  onExpire?: () => void;
}

let toasts: Toast[] = [];
let seq = 1;
const subs = new Set<(t: Toast[]) => void>();
const emit = () => subs.forEach((f) => f(toasts));

export function showToast(t: Omit<Toast, 'id'>, ms = 5000): number {
  const id = seq++;
  toasts = [...toasts.slice(-2), { ...t, id }];
  emit();
  setTimeout(() => {
    const it = toasts.find((x) => x.id === id);
    if (!it) return;
    dismissToast(id);
    it.onExpire?.();
  }, ms);
  return id;
}

export function dismissToast(id: number) {
  toasts = toasts.filter((x) => x.id !== id);
  emit();
}

export function useToasts(): Toast[] {
  const [v, setV] = useState(toasts);
  useEffect(() => {
    subs.add(setV);
    return () => {
      subs.delete(setV);
    };
  }, []);
  return v;
}
