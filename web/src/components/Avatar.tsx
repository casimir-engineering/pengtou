import type { Person } from '../types';
import { langAttr } from '../lib/i18n';
import { IconPersonPlus } from '../icons';

/** One letter, or one Chinese character: the first of the name. */
export function initial(name: string): string {
  const n = (name || '').trim();
  if (!n) return '?';
  const first = Array.from(n)[0];
  return first.toUpperCase();
}

export function Avatar({ person, size = 'sm' }: { person?: Person | null; size?: 'xs' | 'sm' | 'md' | 'lg' }) {
  const cls = `q-avatar q-avatar--${size}`;
  if (!person)
    return (
      <span class={cls + ' q-avatar--add'} aria-hidden="true">
        <IconPersonPlus />
      </span>
    );
  if (person.avatar)
    return (
      <span class={cls} aria-hidden="true">
        <img src={person.avatar} alt="" loading="lazy" decoding="async" />
      </span>
    );
  const ch = initial(person.name);
  return (
    <span class={cls} style={{ '--c': person.color } as any} lang={langAttr(ch)} aria-hidden="true">
      {ch}
    </span>
  );
}
