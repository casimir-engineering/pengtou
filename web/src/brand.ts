import brandJson from '../../brand.json';
import type { Lang } from './types';

export const brand = brandJson as { name: string; nameZh: string; short: string };

export function brandName(lang: Lang): string {
  const zh = brand.nameZh || brand.name;
  return lang === 'zh' || brand.name === zh ? zh : zh + ' ' + brand.name;
}
