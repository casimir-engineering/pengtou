import { readFileSync } from 'node:fs';

// The product name lives only in brand.json at the repo root.
const raw = JSON.parse(readFileSync(new URL('../brand.json', import.meta.url), 'utf8'));
export const brand = {
  name: String(raw.name || 'App'),
  nameZh: String(raw.nameZh || raw.name || 'App'),
  short: String(raw.short || raw.name || 'App'),
};
