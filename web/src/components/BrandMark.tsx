import { brand } from '../brand';
import type { Lang } from '../types';

/** The Chinese name is the mark in every language; English readers get the English name after it. */
export function BrandMark({ lang }: { lang: Lang }) {
  const zh = brand.nameZh || brand.name;
  return (
    <span class="q-brand">
      <span class="q-brand__mark" lang="zh-CN">
        {zh}
      </span>
      {lang !== 'zh' && brand.name !== zh && <span class="q-brand__en">{brand.name}</span>}
    </span>
  );
}
