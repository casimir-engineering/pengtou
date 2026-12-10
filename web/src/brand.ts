import brandJson from '../../brand.json';
import type { Lang } from './types';

export const brand = brandJson as { name: string; nameZh: string; short: string };

export function brandName(lang: Lang): string {
  return lang === 'zh' ? brand.nameZh || brand.name : brand.name;
}
