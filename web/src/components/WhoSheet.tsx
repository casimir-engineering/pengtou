import { useEffect, useRef, useState } from 'preact/hooks';
import type { Person } from '../types';
import { langAttr, t } from '../lib/i18n';
import { avatarBlob } from '../lib/images';
import { showToast } from '../lib/toast';
import { IconImage, IconPencil, IconPersonPlus, IconX } from '../icons';
import { useList } from './context';
import { Avatar } from './Avatar';

type Mode = 'choose' | 'new' | 'me';

/** "Who are you?" on a first visit; from the header avatar, the people of the list: pick who is
 *  writing, change a name or picture, add someone. The device only remembers the last one picked. */
export function WhoSheet({ onDone, first }: { onDone: (id: string | null) => void; first: boolean }) {
  const { store, state } = useList();
  const me = store.person(store.me);
  const [mode, setMode] = useState<Mode>(me && !first ? 'me' : state.people.length ? 'choose' : 'new');
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const titleId = 'q-who-title';

  useEffect(() => {
    if (mode === 'new') requestAnimationFrame(() => nameInput.current?.focus());
    if (mode === 'me') setName(me?.name || '');
  }, [mode, me?.id]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onDone(store.me);
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);

  const pickPhoto = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const url = await store.upload(await avatarBlob(f, 256));
      if (mode === 'me' && me) await store.updatePerson(me.id, { avatar: url });
      else setAvatar(url);
    } catch {
      showToast({ text: t('toast.uploadFailed') });
    } finally {
      setBusy(false);
    }
  };

  const join = async (e: Event) => {
    e.preventDefault();
    const n = name.trim();
    if (!n || busy) return;
    setBusy(true);
    setError('');
    try {
      const p = await store.addPerson(n, avatar);
      store.setMe(p.id);
      if (first) return onDone(p.id);
      // added from the people list: stay there, with the new person selected
      setBusy(false);
      setName(p.name);
      setMode('me');
    } catch (err: any) {
      setError(err?.message || t('toast.saveFailed'));
      setBusy(false);
    }
  };

  const rename = () => {
    const n = name.trim();
    if (me && n && n !== me.name) store.updatePerson(me.id, { name: n.slice(0, 40) }).catch(() => showToast({ text: t('toast.saveFailed') }));
  };

  const choose = (p: Person) => {
    if (mode === 'me') rename();
    store.setMe(p.id);
    // on a first visit picking a name is all there is to do; in the people list the sheet stays open
    if (mode !== 'me') onDone(p.id);
  };

  const people = (
    <ul class="q-people">
      {state.people.map((p) => (
        <li key={p.id}>
          <button
            type="button"
            class={'q-person' + (p.id === store.me ? ' q-person--me' : '')}
            aria-pressed={p.id === store.me}
            onClick={() => choose(p)}
          >
            <Avatar person={p} size="lg" />
            <span class="q-person__name" lang={langAttr(p.name)}>
              {p.name}
            </span>
          </button>
        </li>
      ))}
      <li>
        <button
          type="button"
          class="q-person q-person--new"
          onClick={() => {
            setName('');
            setAvatar(null);
            setMode('new');
          }}
        >
          <span class="q-avatar q-avatar--lg q-avatar--add">
            <IconPersonPlus />
          </span>
          <span class="q-person__name">{t('who.new')}</span>
        </button>
      </li>
    </ul>
  );

  const fileInput = (
    <input
      ref={file}
      type="file"
      accept="image/*"
      hidden
      onChange={(e) => {
        const input = e.target as HTMLInputElement;
        pickPhoto(input.files?.[0]);
        input.value = '';
      }}
    />
  );

  const closeBtn = (
    <button type="button" class="q-iconbtn q-sheet__close" aria-label={t('who.close')} onClick={() => onDone(store.me)}>
      <IconX />
    </button>
  );

  return (
    <div class="q-scrim" onClick={(e) => e.target === e.currentTarget && onDone(store.me)}>
      <div class="q-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        {mode === 'choose' && (
          <>
            <div class="q-sheet__head">
              <h2 class="q-sheet__title" id={titleId}>
                {t('who.title')}
              </h2>
              {!first && closeBtn}
            </div>
            <p class="q-sheet__sub">{t('who.sub')}</p>
            {people}
          </>
        )}

        {mode === 'new' && (
          <>
            <div class="q-sheet__head">
              <h2 class="q-sheet__title" id={titleId}>
                {t('who.new')}
              </h2>
            </div>
            <form class="q-newperson" id="q-newperson" onSubmit={join}>
              <button
                type="button"
                class="q-photo"
                aria-label={avatar ? t('who.changePhoto') : t('who.photo')}
                data-tip={avatar ? t('who.changePhoto') : t('who.photo')}
                onClick={() => file.current?.click()}
              >
                {avatar ? (
                  <>
                    <span class="q-avatar q-avatar--lg">
                      <img src={avatar} alt="" />
                    </span>
                    <span class="q-photo__edit">
                      <IconPencil />
                    </span>
                  </>
                ) : (
                  <span class="q-avatar q-avatar--lg q-avatar--add">
                    <IconImage />
                  </span>
                )}
              </button>
              <input
                ref={nameInput}
                class="q-input"
                value={name}
                maxLength={40}
                placeholder={t('who.name')}
                aria-label={t('who.name')}
                autoComplete="name"
                onInput={(e) => setName((e.target as HTMLInputElement).value)}
              />
              <p class="q-newperson__note">{error || t('who.note')}</p>
              {fileInput}
            </form>
            <div class="q-sheet__actions">
              {(state.people.length > 0 || !first) && (
                <button type="button" class="q-btn" onClick={() => (state.people.length ? setMode(me && !first ? 'me' : 'choose') : onDone(store.me))}>
                  {t('who.back')}
                </button>
              )}
              <button type="submit" form="q-newperson" class="q-btn q-btn--primary" disabled={!name.trim() || busy}>
                {first ? t('who.join') : t('who.add')}
              </button>
            </div>
          </>
        )}

        {mode === 'me' && me && (
          <>
            <div class="q-sheet__head">
              <h2 class="q-sheet__title" id={titleId}>
                {t('who.you')}
              </h2>
              {closeBtn}
            </div>
            {people}
            <div class="q-sheet__rule" />
            <form
              class="q-newperson"
              onSubmit={(e) => {
                e.preventDefault();
                rename();
                onDone(store.me);
              }}
            >
              <button
                type="button"
                class="q-photo"
                aria-label={t('who.changePhoto')}
                data-tip={t('who.changePhoto')}
                onClick={() => file.current?.click()}
              >
                <Avatar person={me} size="lg" />
                <span class="q-photo__edit">
                  <IconPencil />
                </span>
              </button>
              <input
                class="q-input"
                value={name}
                maxLength={40}
                aria-label={t('who.name')}
                onInput={(e) => setName((e.target as HTMLInputElement).value)}
                onBlur={rename}
              />
              {fileInput}
            </form>
          </>
        )}
      </div>
    </div>
  );
}
