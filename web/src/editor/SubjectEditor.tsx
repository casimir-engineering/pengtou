import { useEffect, useRef, useState } from 'preact/hooks';
import type { Subject } from '../types';
import { t } from '../lib/i18n';
import { downsize, imageFiles } from '../lib/images';
import { showToast } from '../lib/toast';
import { useList } from '../components/context';
import { IconImage } from '../icons';
import { MdEditor, type MdEditorApi } from './MdEditor';

export { MdEditor };
export type { MdEditorApi };

/** Editing a subject in place: the card holds the title field, this is the description and its bar. */
export function CardEditor(props: {
  subject: Subject;
  titleRef: { current: HTMLTextAreaElement | null };
  apiRef: { current: MdEditorApi | null };
  onClose: () => void;
  /** The edit started on the title: the caret stays there. */
  titleFirst?: boolean;
}) {
  const { subject } = props;
  const { store } = useList();
  const root = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const saved = useRef({ title: subject.title, description: subject.description });
  const timer = useRef<number>();
  const [uploading, setUploading] = useState(0);
  const [filedrop, setFiledrop] = useState(false);

  const save = () => {
    clearTimeout(timer.current);
    const api = props.apiRef.current;
    if (!api) return;
    const title = (props.titleRef.current?.value || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    const description = api.value();
    const patch: Partial<Subject> = {};
    if (title && title !== saved.current.title) patch.title = title;
    if (description !== saved.current.description) patch.description = description;
    if (!Object.keys(patch).length) return;
    saved.current = { title: patch.title ?? saved.current.title, description };
    store.patchSubject(subject.id, patch);
  };
  const later = () => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(save, 1200);
  };
  const close = () => {
    save();
    props.onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  const insertImages = async (files: File[], at?: number) => {
    for (const f of files) {
      setUploading((n) => n + 1);
      try {
        const url = await store.upload(await downsize(f, 1600));
        props.apiRef.current?.insertImage(url, at);
        at = undefined;
        later();
      } catch (e) {
        console.warn(e);
        showToast({ text: t('toast.uploadFailed') });
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  // the card's title field saves through here too
  useEffect(() => {
    const input = props.titleRef.current;
    if (!input) return;
    const onInput = () => later();
    const onBlur = () => save();
    input.addEventListener('input', onInput);
    input.addEventListener('blur', onBlur);
    return () => {
      input.removeEventListener('input', onInput);
      input.removeEventListener('blur', onBlur);
      save();
    };
  }, []);

  // the page is going away (reload, tab closed, phone switching apps): send what was typed
  useEffect(() => {
    const flush = () => save();
    const hidden = () => document.visibilityState === 'hidden' && save();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);

  // a click or tap outside the card closes the editor
  useEffect(() => {
    const down = (e: Event) => {
      const tgt = e.target as Element;
      const card = root.current?.closest('.q-card');
      if (!card || card.contains(tgt) || tgt.closest('.q-toast, .q-scrim, .q-pop')) return;
      closeRef.current();
    };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, []);

  return (
    <div
      class={'q-editor' + (filedrop ? ' q-editor--filedrop' : '')}
      ref={root}
      onDragOver={(e) => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
          e.preventDefault();
          setFiledrop(true);
        }
      }}
      onDragLeave={() => setFiledrop(false)}
      onDrop={() => setFiledrop(false)}
    >
      <MdEditor
        initial={subject.description}
        placeholder={t('composer.desc')}
        people={() => store.view?.people || []}
        me={() => store.me}
        apiRef={props.apiRef}
        autoFocus={!props.titleFirst}
        onChange={later}
        onBlur={save}
        onSubmit={() => closeRef.current()}
        onEscape={() => closeRef.current()}
        onFiles={insertImages}
      />
      <div class="q-editor__bar">
        <button
          type="button"
          class="q-iconbtn"
          aria-label={t('editor.addPicture')}
          data-tip={t('editor.addPicture')}
          onClick={() => fileRef.current?.click()}
        >
          <IconImage />
        </button>
        <span class="q-editor__hint">{uploading > 0 ? t('composer.uploading') : ''}</span>
        <button type="button" class="q-btn q-btn--primary" onClick={close}>
          {t('editor.done')}
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const input = e.target as HTMLInputElement;
          const files = imageFiles(input.files);
          input.value = '';
          if (files.length) insertImages(files);
        }}
      />
    </div>
  );
}
