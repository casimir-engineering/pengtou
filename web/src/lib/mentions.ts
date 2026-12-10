import type { Person } from '../types';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let cacheKey = '';
let cacheRe: RegExp | null = null;
let cacheMap = new Map<string, Person>();

/**
 * A mention is `@Name` for an existing person's name, case-insensitive, longest name first,
 * and the character after it is not a letter or digit (as on the server), except that a Latin
 * name may be followed directly by a Chinese character.
 */
export function mentionRegex(people: Person[]): { re: RegExp | null; byName: Map<string, Person> } {
  const key = people.map((p) => p.id + ':' + p.name).join('|');
  if (key !== cacheKey) {
    cacheKey = key;
    const names = people.map((p) => p.name).filter(Boolean).sort((a, b) => b.length - a.length);
    cacheMap = new Map(people.map((p) => [p.name.toLowerCase(), p]));
    // A Latin name may run straight into Chinese text ("@Mei Lin有关报价", common in translations).
    const han = /\p{Script=Han}$/u;
    const alt = names.map((n) => esc(n) + (han.test(n) ? '(?![\\p{L}\\p{N}])' : '(?![^\\P{L}\\p{Script=Han}]|\\p{N})'));
    cacheRe = names.length ? new RegExp('@(' + alt.join('|') + ')', 'giu') : null;
  }
  return { re: cacheRe, byName: cacheMap };
}
