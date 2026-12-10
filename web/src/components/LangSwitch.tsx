import { setLang, t, useLang } from '../lib/i18n';

export function LangSwitch() {
  const lang = useLang();
  return (
    <div class="q-lang" role="group" aria-label={t('header.language')}>
      <button
        type="button"
        class={'q-lang__opt' + (lang === 'en' ? ' q-lang__opt--on' : '')}
        aria-pressed={lang === 'en'}
        lang="en"
        onClick={() => setLang('en')}
      >
        EN
      </button>
      <button
        type="button"
        class={'q-lang__opt' + (lang === 'zh' ? ' q-lang__opt--on' : '')}
        aria-pressed={lang === 'zh'}
        lang="zh-CN"
        onClick={() => setLang('zh')}
      >
        中
      </button>
    </div>
  );
}
