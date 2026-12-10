import { useEffect, useMemo, useState } from 'preact/hooks';
import { t } from '../lib/i18n';
import { api } from '../lib/api';
import { searchOrder } from '../lib/search';
import { IconSearch, IconX } from '../icons';
import { useList } from './context';
import { Card } from './Card';

const NONE = new Map<string, number>();

/** The line at the top of the list: type to find a subject. */
export function SearchBar({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div class={'q-search' + (value ? ' q-search--on' : '')} role="search">
      <IconSearch class="q-search__icon" />
      <input
        class="q-search__input"
        type="search"
        value={value}
        placeholder={t('search.placeholder')}
        aria-label={t('search.placeholder')}
        enterkeyhint="search"
        autocomplete="off"
        maxLength={200}
        onInput={(e) => onChange((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.preventDefault();
            onChange('');
          }
        }}
      />
      {value && (
        <button type="button" class="q-iconbtn q-search__clear" aria-label={t('search.clear')} onClick={() => onChange('')}>
          <IconX />
        </button>
      )}
    </div>
  );
}

/** What the search found, closest first: matching words at once, then subjects close in meaning. */
export function SearchResults({ query }: { query: string }) {
  const { state } = useList();
  const [meaning, setMeaning] = useState<{ q: string; scores: Map<string, number> }>({ q: '', scores: new Map() });
  const q = query.trim();

  useEffect(() => {
    if (!q) return;
    let stale = false;
    const id = setTimeout(async () => {
      try {
        const r = await api.search(state.list.key, q);
        if (!stale) setMeaning({ q, scores: new Map(r.results.map((x) => [x.id, x.score])) });
      } catch {
        /* the word matches are still shown */
      }
    }, 180);
    return () => {
      stale = true;
      clearTimeout(id);
    };
  }, [q, state.list.key]);

  // meanings found for the letters typed so far stay until the new ones arrive, so the list does not jump
  const near = meaning.q && q.startsWith(meaning.q) ? meaning.scores : NONE;
  const found = useMemo(() => searchOrder(state.subjects, q, near), [state.subjects, q, near]);
  const waiting = meaning.q !== q;

  return (
    <section class="q-board q-results" aria-live="polite">
      {found.length > 0 ? (
        <ol class="q-board__list">
          {found.map((s) => (
            <Card key={s.id} subject={s} children={[]} done={s.discussed} />
          ))}
        </ol>
      ) : (
        !waiting && <p class="q-empty">{t('search.none', { q })}</p>
      )}
    </section>
  );
}
