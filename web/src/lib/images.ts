// Pictures are downsized in the browser before upload.

export function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode'));
    };
    img.src = url;
  });
}

function toBlob(canvas: HTMLCanvasElement, type: string, q: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), type, q);
    } catch {
      resolve(null);
    }
  });
}

async function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  const webp = await toBlob(canvas, 'image/webp', 0.86);
  if (webp && webp.type === 'image/webp') return webp;
  const jpeg = await toBlob(canvas, 'image/jpeg', 0.86);
  if (jpeg) return jpeg;
  throw new Error('encode');
}

/** Fit inside max×max (never enlarges). GIFs are kept as is so they stay animated. */
export async function downsize(file: Blob, max = 1600): Promise<Blob> {
  if (file.type === 'image/gif' && file.size < 8 * 1024 * 1024) return file;
  const img = await loadImage(file);
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  if (scale === 1 && (file.type === 'image/webp' || file.type === 'image/jpeg') && file.size < 1.5 * 1024 * 1024)
    return file;
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  if (file.type !== 'image/png' && file.type !== 'image/webp') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(img, 0, 0, w, h);
  return encode(c);
}

/** The square of `side` picture pixels starting at (sx, sy), as a size×size picture (never enlarged). */
export async function squareBlob(img: HTMLImageElement, sx: number, sy: number, side: number, size = 256): Promise<Blob> {
  const out = Math.max(1, Math.min(size, Math.round(side)));
  const c = document.createElement('canvas');
  c.width = out;
  c.height = out;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out, out);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
  return encode(c);
}

/** Square avatar, centre-cropped, size×size. */
export async function avatarBlob(file: Blob, size = 256): Promise<Blob> {
  const img = await loadImage(file);
  const s = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - s) / 2;
  const sy = (img.naturalHeight - s) / 2;
  const out = Math.min(size, s);
  const c = document.createElement('canvas');
  c.width = out;
  c.height = out;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out, out);
  ctx.drawImage(img, sx, sy, s, s, 0, 0, out, out);
  return encode(c);
}

export function imageFiles(list: FileList | DataTransferItemList | null | undefined): File[] {
  const out: File[] = [];
  if (!list) return out;
  for (let i = 0; i < list.length; i++) {
    const it = list[i] as any;
    const f: File | null = it instanceof File ? it : it.kind === 'file' ? it.getAsFile() : null;
    if (f && /^image\/(png|jpeg|webp|gif)$/.test(f.type)) out.push(f);
    else if (f && f.type.startsWith('image/')) out.push(f); // heic etc. may still decode in Safari
  }
  return out;
}
