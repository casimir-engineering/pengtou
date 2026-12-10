import { useEffect, useRef, useState } from 'preact/hooks';
import type { Subject } from '../types';
import { t } from '../lib/i18n';
import { toggleTask } from '../lib/markdown';
import { downsize } from '../lib/images';
import { showToast } from '../lib/toast';
import { useList } from './context';
import { Markdown } from './Markdown';
import { useEditorModule } from './LazyEditor';
import type { MdEditorApi } from '../editor/MdEditor';

/**
 * What was decided. Always there on an open card; writable in place at any time (no pencil needed):
 * a quiet prompt when empty, the live editor while writing, rendered (translated if need be) otherwise.
 */
export function Conclusion({ subject: s, shown, lang }: { subject: Subject; shown: string; lang?: string }) {
  const { store, state } = useList();
  const [writing, setWriting] = useState(false);
  const editor = useEditorModule(writing);
  const api = useRef<MdEditorApi | null>(null);
  const saved = useRef(s.conclusion);
  const timer = useRef<number>();

  const save = () => {
    clearTimeout(timer.current);
    const v = api.current ? api.current.value().replace(/\s+$/, '') : saved.current;
    if (v === saved.current) return;
    saved.current = v;
    store.patchSubject(s.id, { conclusion: v });
  };
  const close = () => {
    save();
    setWriting(false);
  };
  useEffect(() => {
    if (!writing) saved.current = s.conclusion;
  }, [s.conclusion, writing]);
  useEffect(() => () => clearTimeout(timer.current), []);
  // the page is going away (reload, tab closed, phone switching apps): send what was typed
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const flush = () => saveRef.current();
    const hidden = () => document.visibilityState === 'hidden' && saveRef.current();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);

  const addPictures = async (files: File[], at?: number) => {
    for (const f of files) {
      try {
        const url = await store.upload(await downsize(f, 1600));
        api.current?.insertImage(url, at);
        at = undefined;
      } catch {
        showToast({ text: t('toast.uploadFailed') });
      }
    }
  };

  return (
    <section class={'q-conclusion' + (writing ? ' q-conclusion--writing' : '')} data-nodrag="">
      <div class="q-conclusion__label">{t('card.conclusion')}</div>
      {writing ? (
        editor ? (
          <editor.MdEditor
            class="q-conclusion__editor"
            initial={s.conclusion}
            placeholder={t('card.conclusionPrompt')}
            people={() => store.view?.people || []}
            me={() => store.me}
            apiRef={api}
            autoFocus
            onChange={() => {
              clearTimeout(timer.current);
              timer.current = window.setTimeout(save, 1200);
            }}
            onBlur={close}
            onSubmit={close}
            onEscape={close}
            onFiles={addPictures}
          />
        ) : (
          <div class="q-conclusion__editor" />
        )
      ) : shown.trim() ? (
        <div
          class="q-conclusion__text"
          onClick={(e) => {
            if ((e.target as Element).closest('a, input')) return;
            setWriting(true);
          }}
        >
          <Markdown
            text={shown}
            people={state.people}
            me={store.me}
            lang={lang}
            nodrag
            onToggleTask={(i) => store.patchSubject(s.id, { conclusion: toggleTask(s.conclusion, i) })}
          />
        </div>
      ) : (
        <button type="button" class="q-conclusion__prompt" onClick={() => setWriting(true)}>
          {t('card.conclusionPrompt')}
        </button>
      )}
    </section>
  );
}
