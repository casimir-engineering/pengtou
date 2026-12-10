import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../lib/i18n';
import { downsize, squareBlob } from '../lib/images';
import type { ListStore } from '../lib/store';

interface Job {
  /** A picture just chosen, or the address of the one in use. */
  source: Blob | string;
  done: (r: { crop: Blob; file: Blob | null } | null) => void;
}

let open: ((job: Job) => void) | null = null;

/** Ask for a picture file. Resolves only if one is chosen. */
function pickFile(): Promise<File> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.hidden = true;
    document.body.appendChild(input);
    input.onchange = () => {
      const f = input.files?.[0];
      input.remove();
      if (f) resolve(f);
    };
    input.click();
  });
}

/**
 * Choose and frame a profile picture. With a picture already in use, the frame opens on it (the
 * whole picture when it was chosen here) and another can be chosen from there.
 * Resolves with the addresses to save, or null when cancelled.
 */
export async function framePhoto(
  store: ListStore,
  current?: { avatar?: string | null; photo?: string | null } | null,
): Promise<{ avatar: string; photo: string | null } | null> {
  if (!open) return null;
  const source: Blob | string = current?.avatar ? current.photo || current.avatar : await pickFile();
  const r = await new Promise<{ crop: Blob; file: Blob | null } | null>((done) => open!({ source, done }));
  if (!r) return null;
  const whole = r.file || (typeof source === 'string' ? null : source);
  const photo = whole ? await store.upload(await downsize(whole, 1280)) : current?.photo || null;
  const avatar = await store.upload(r.crop);
  return { avatar, photo };
}

const MAX_ZOOM = 5;

/** The sheet where a profile picture is moved and zoomed inside a round frame. Mounted once per list. */
export function CropSheet() {
  const [job, setJob] = useState<Job | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [file, setFile] = useState<Blob | null>(null);
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => {
    open = (j) => {
      setFile(null);
      setImg(null);
      setView({ zoom: 1, x: 0, y: 0 });
      setBusy(false);
      setJob(j);
    };
    return () => {
      open = null;
    };
  }, []);

  const load = async (src: Blob | string) => {
    try {
      const blob = typeof src === 'string' ? await (await fetch(src)).blob() : src;
      const el = new Image();
      el.src = URL.createObjectURL(blob);
      await el.decode();
      setImg(el);
      setView({ zoom: 1, x: 0, y: 0 });
    } catch {
      finish(null);
    }
  };

  useEffect(() => {
    if (job) load(job.source);
  }, [job]);

  useEffect(() => {
    if (!job) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && finish(null);
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [job]);

  const finish = (r: { crop: Blob; file: Blob | null } | null) => {
    job?.done(r);
    setJob(null);
    setImg(null);
  };

  // the wheel zooms; listened to directly so the page behind does not scroll
  const wheel = useRef<(up: boolean) => void>(() => {});
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const on = (e: WheelEvent) => {
      e.preventDefault();
      wheel.current(e.deltaY < 0);
    };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, [job, img]);

  if (!job) return null;

  const side = Math.min(300, (typeof window !== 'undefined' ? window.innerWidth : 360) - 88);
  // at zoom 1 the picture just fills the frame
  const fill = img ? side / Math.min(img.naturalWidth, img.naturalHeight) : 1;
  const scale = fill * view.zoom;
  const clamp = (v: { zoom: number; x: number; y: number }) => {
    if (!img) return v;
    const zoom = Math.max(1, Math.min(MAX_ZOOM, v.zoom));
    const mx = Math.max(0, (img.naturalWidth * fill * zoom - side) / 2);
    const my = Math.max(0, (img.naturalHeight * fill * zoom - side) / 2);
    return { zoom, x: Math.max(-mx, Math.min(mx, v.x)), y: Math.max(-my, Math.min(my, v.y)) };
  };
  const zoomTo = (zoom: number) => setView((v) => clamp({ zoom, x: (v.x * zoom) / v.zoom, y: (v.y * zoom) / v.zoom }));

  wheel.current = (up) => zoomTo(view.zoom * (up ? 1.1 : 1 / 1.1));

  const save = async () => {
    if (!img || busy) return;
    setBusy(true);
    const span = side / scale;
    const sx = img.naturalWidth / 2 - view.x / scale - span / 2;
    const sy = img.naturalHeight / 2 - view.y / scale - span / 2;
    try {
      finish({ crop: await squareBlob(img, sx, sy, span, 256), file });
    } catch {
      finish(null);
    }
  };

  return (
    <div class="q-scrim" onClick={(e) => e.target === e.currentTarget && finish(null)}>
      <div class="q-sheet q-crop" role="dialog" aria-modal="true" aria-label={t('crop.title')}>
        <h2 class="q-sheet__title">{t('crop.title')}</h2>
        <p class="q-crop__hint">{t('crop.hint')}</p>
        <div
          ref={stage}
          class="q-crop__stage"
          style={{ width: side + 'px', height: side + 'px' }}
          onPointerDown={(e) => {
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
            touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          }}
          onPointerMove={(e) => {
            const was = touches.current.get(e.pointerId);
            if (!was) return;
            const all = touches.current;
            if (all.size === 1) {
              setView((v) => clamp({ ...v, x: v.x + e.clientX - was.x, y: v.y + e.clientY - was.y }));
            } else if (all.size === 2) {
              const other = [...all.entries()].find(([id]) => id !== e.pointerId)![1];
              const before = Math.hypot(was.x - other.x, was.y - other.y) || 1;
              const now = Math.hypot(e.clientX - other.x, e.clientY - other.y) || 1;
              setView((v) => clamp({ zoom: (v.zoom * now) / before, x: (v.x * now) / before, y: (v.y * now) / before }));
            }
            all.set(e.pointerId, { x: e.clientX, y: e.clientY });
          }}
          onPointerUp={(e) => touches.current.delete(e.pointerId)}
          onPointerCancel={(e) => touches.current.delete(e.pointerId)}
        >
          {img && (
            <img
              src={img.src}
              alt=""
              draggable={false}
              style={{
                width: img.naturalWidth * scale + 'px',
                height: img.naturalHeight * scale + 'px',
                transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px)`,
              }}
            />
          )}
        </div>
        <input
          class="q-crop__zoom"
          type="range"
          min="1"
          max={MAX_ZOOM}
          step="0.01"
          value={view.zoom}
          aria-label={t('crop.zoom')}
          onInput={(e) => zoomTo(parseFloat((e.target as HTMLInputElement).value))}
        />
        <button
            type="button"
            class="q-link q-crop__other"
            onClick={async () => {
              const f = await pickFile();
              setFile(f);
              load(f);
            }}
          >
            {t('crop.other')}
          </button>
        <div class="q-sheet__actions q-crop__actions">
          <button type="button" class="q-btn" onClick={() => finish(null)}>
            {t('crop.cancel')}
          </button>
          <button type="button" class="q-btn q-btn--primary" disabled={!img || busy} onClick={save}>
            {t('crop.save')}
          </button>
        </div>
      </div>
    </div>
  );
}
