import { useEffect, useState } from 'preact/hooks';
import { brandName } from '../brand';
import { BrandMark } from './BrandMark';
import { langAttr, t, useLang } from '../lib/i18n';
import { api } from '../lib/api';
import { recentLists, rememberList } from '../lib/local';
import { linkClick, navigate } from '../lib/router';
import { IconArrowRight } from '../icons';
import { LangSwitch } from './LangSwitch';
import { ThemeButton } from './ThemeButton';

function when(ts: number, lang: string): string {
  const d = new Date(ts);
  const today = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(today) - day(d)) / 86400000);
  if (diff <= 0) return t('home.today');
  if (diff === 1) return t('home.yesterday');
  if (lang === 'zh') return `${d.getMonth() + 1}月${d.getDate()}日`;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const s = `${d.getDate()} ${months[d.getMonth()]}`;
  return d.getFullYear() === today.getFullYear() ? s : `${s} ${d.getFullYear()}`;
}

export function Home() {
  const lang = useLang();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const recent = recentLists();

  useEffect(() => {
    document.title = brandName(lang);
  }, [lang]);

  const create = async (e: Event) => {
    e.preventDefault();
    const n = name.trim();
    if (!n || busy) return;
    setBusy(true);
    setError('');
    try {
      const r = await api.createList(n.slice(0, 80));
      rememberList(r.key, n);
      navigate('/q/' + r.key);
    } catch {
      setError(t('home.createFailed'));
      setBusy(false);
    }
  };

  return (
    <main class="q-home">
      <div class="q-home__top">
        <span class="q-home__brand"><BrandMark lang={lang} /></span>
        <div class="q-home__tools">
          <LangSwitch />
          <ThemeButton />
        </div>
      </div>
      <h1 class="q-home__title">{t('home.title')}</h1>
      <p class="q-home__lead">{t('home.lead')}</p>
      <form class="q-home__new" onSubmit={create}>
        <input
          class="q-input"
          value={name}
          maxLength={80}
          placeholder={t('home.namePlaceholder')}
          aria-label={t('home.nameLabel')}
          onInput={(e) => setName((e.target as HTMLInputElement).value)}
        />
        <button type="submit" class="q-btn q-btn--primary" disabled={!name.trim() || busy}>
          {t('home.create')}
        </button>
      </form>
      <p class="q-home__note">{t('home.note')}</p>
      {error && <p class="q-home__error">{error}</p>}
      {recent.length > 0 && (
        <section class="q-lists">
          <h2 class="q-lists__label">{t('home.recent')}</h2>
          <ul>
            {recent.map((r) => (
              <li key={r.key}>
                <a class="q-lists__item" href={'/q/' + r.key} onClick={(e) => linkClick(e as MouseEvent, '/q/' + r.key)}>
                  <span class="q-lists__name" lang={langAttr(r.name)}>
                    {r.name}
                  </span>
                  <span class="q-lists__when">{when(r.openedAt, lang)}</span>
                  <IconArrowRight />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
