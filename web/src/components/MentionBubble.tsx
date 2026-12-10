import { useEffect, useRef, useState } from 'preact/hooks';
import { langAttr, t } from '../lib/i18n';
import { avatarBlob } from '../lib/images';
import { showToast } from '../lib/toast';
import { IconPencil } from '../icons';
import { useList } from './context';
import { initial } from './Avatar';

interface Shown {
  id: string;
  chip: Element;
  /** Clicked: the picture stays, bigger, and can be changed. Otherwise it follows the pointer's hover. */
  pinned: boolean;
}

/**
 * The face behind a name, in the text or as a card's author. Pointing at it (or a long press) shows the person's
 * picture above it; a click keeps it there, bigger, where it can be changed; a click elsewhere closes it.
 */
export function MentionBubble() {
  const { store, state } = useList();
  const [shown, setShown] = useState<Shown | null>(null);
  const [busy, setBusy] = useState(false);
  const cur = useRef<Shown | null>(null);
  cur.current = shown;
  const bubble = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const mention = (t: EventTarget | null) => {
      const el = t instanceof Element ? t.closest('.q-mention[data-person], .q-card__by[data-person]') : null;
      return el && !el.closest('.cm-editor, .q-drag') ? el : null;
    };
    const show = (chip: Element, pinned: boolean) => setShown({ id: chip.getAttribute('data-person') || '', chip, pinned });
    let press = 0;

    const over = (e: MouseEvent) => {
      const chip = mention(e.target);
      // an author already has a small picture beside the name: only a click shows the big one
      if (chip && chip.matches('.q-mention') && !cur.current?.pinned) show(chip, false);
    };
    const out = (e: MouseEvent) => {
      if (cur.current && !cur.current.pinned && mention(e.target)) setShown(null);
    };
    const click = (e: MouseEvent) => {
      const chip = mention(e.target);
      if (!chip) return;
      // the name is not a way into the card's text: the click belongs to the person
      e.stopPropagation();
      e.preventDefault();
      show(chip, true);
    };
    const down = (e: PointerEvent) => {
      clearTimeout(press);
      const chip = mention(e.target);
      if (chip && chip.matches('.q-mention') && e.pointerType === 'touch') press = window.setTimeout(() => show(chip, false), 380);
      if (!cur.current) return;
      const t = e.target as Node;
      if (bubble.current?.contains(t) || (chip && chip === cur.current.chip)) return;
      setShown(null);
    };
    const up = () => clearTimeout(press);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && cur.current && setShown(null);
    const gone = () => cur.current && setShown(null);

    document.addEventListener('mouseover', over);
    document.addEventListener('mouseout', out);
    document.addEventListener('click', click, true);
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);
    document.addEventListener('keydown', key);
    document.addEventListener('scroll', gone, true);
    window.addEventListener('resize', gone);
    return () => {
      clearTimeout(press);
      document.removeEventListener('mouseover', over);
      document.removeEventListener('mouseout', out);
      document.removeEventListener('click', click, true);
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', up, true);
      document.removeEventListener('keydown', key);
      document.removeEventListener('scroll', gone, true);
      window.removeEventListener('resize', gone);
    };
  }, []);

  const person = shown ? state.people.find((p) => p.id === shown.id) : undefined;
  if (!shown || !person || !shown.chip.isConnected) return null;

  const size = shown.pinned ? 104 : 48;
  const r = shown.chip.getBoundingClientRect();
  const gap = 8;
  const above = r.top - size - gap >= 6;
  const left = Math.max(6, Math.min(window.innerWidth - size - 6, r.left + r.width / 2 - size / 2));
  const top = above ? r.top - size - gap : r.bottom + gap;

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const url = await store.upload(await avatarBlob(f, 256));
      await store.updatePerson(person.id, { avatar: url });
    } catch {
      showToast({ text: t('toast.uploadFailed') });
    } finally {
      setBusy(false);
    }
  };

  const face = person.avatar ? (
    <img src={person.avatar} alt="" decoding="async" />
  ) : (
    <span lang={langAttr(initial(person.name))}>{initial(person.name)}</span>
  );
  const style = { left: left + 'px', top: top + 'px' } as any;
  const pic = { '--size': size + 'px', '--c': person.color } as any;

  if (!shown.pinned)
    return (
      <div class="q-face" style={style} aria-hidden="true">
        <span class="q-avatar q-face__pic" style={pic}>{face}</span>
      </div>
    );

  return (
    <div class={'q-face q-face--pinned' + (busy ? ' q-face--busy' : '')} style={style} ref={bubble}>
      <button
        type="button"
        class="q-avatar q-face__pic"
        style={pic}
        aria-label={person.avatar ? t('who.changePhoto') : t('who.photo')}
        onClick={() => file.current?.click()}
      >
        {face}
        <span class="q-face__edit">
          <IconPencil />
        </span>
      </button>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const input = e.target as HTMLInputElement;
          pick(input.files?.[0]);
          input.value = '';
        }}
      />
    </div>
  );
}
