import { useRef, useState } from 'preact/hooks';
import { brandName } from '../brand';
import { BrandMark } from './BrandMark';
import { langAttr, t } from '../lib/i18n';
import { isMuted, setMuted } from '../sound';
import { linkClick } from '../lib/router';
import { IconChevronLeft, IconPencil, IconSpeakerOff, IconSpeakerOn } from '../icons';
import { useList } from './context';
import { Avatar } from './Avatar';
import { LangSwitch } from './LangSwitch';
import { ThemeButton } from './ThemeButton';

export function listTitle(list: { name: string; nameTr: string | null; lang: string }, lang: string) {
  return list.nameTr && list.lang && list.lang !== lang ? list.nameTr : list.name;
}

export function Header({ onWho, offline }: { onWho: () => void; offline: boolean }) {
  const { store, state, lang } = useList();
  const me = store.person(store.me);
  const [muted, setM] = useState(isMuted());
  const [renaming, setRenaming] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const title = listTitle(state.list, lang);

  const finishRename = (save: boolean) => {
    const v = input.current?.value.trim() || '';
    setRenaming(false);
    if (save && v && v !== state.list.name) store.renameList(v.slice(0, 80));
  };

  return (
    <header class="q-header">
      <a class="q-header__home" href="/" aria-label={t('header.home')} onClick={(e) => linkClick(e as MouseEvent, '/')}>
        <IconChevronLeft />
        <span class="q-header__brand"><BrandMark lang={lang} /></span>
      </a>
      <div class="q-header__title">
        {renaming ? (
          <input
            ref={input}
            class="q-header__name-input"
            defaultValue={state.list.name}
            maxLength={80}
            aria-label={t('header.nameLabel')}
            onKeyDown={(e) => {
              if (e.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter') finishRename(true);
              if (e.key === 'Escape') finishRename(false);
            }}
            onBlur={() => finishRename(true)}
          />
        ) : (
          <h1 class="q-header__name">
            <button
              type="button"
              class="q-header__name-btn"
              data-tip={t('header.rename')}
              data-tip-side="below"
              onClick={() => {
                setRenaming(true);
                requestAnimationFrame(() => input.current?.select());
              }}
            >
              <span class="q-header__name-text" lang={langAttr(title)}>
                {title}
              </span>
              <IconPencil />
            </button>
          </h1>
        )}
      </div>
      <div class="q-header__tools">
        {offline && (
          <span class="q-conn" role="status">
            <span>{t('conn.reconnecting')}</span>
          </span>
        )}
        <LangSwitch />
        <button
          type="button"
          class="q-iconbtn"
          aria-pressed={!muted}
          aria-label={muted ? t('header.soundOff') : t('header.soundOn')}
          data-tip={muted ? t('header.soundOff') : t('header.soundOn')}
          data-tip-side="below"
          onClick={() => {
            setMuted(!muted);
            setM(!muted);
          }}
        >
          {muted ? <IconSpeakerOff /> : <IconSpeakerOn />}
        </button>
        <ThemeButton />
        <button
          type="button"
          class="q-header__me"
          aria-label={me ? me.name : t('who.title')}
          data-tip={me ? t('header.me') : t('who.title')}
          data-tip-side="below end"
          onClick={onWho}
        >
          <Avatar person={me} size="md" />
        </button>
      </div>
    </header>
  );
}
