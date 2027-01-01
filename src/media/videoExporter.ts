import type { Album, Page } from '../types';

export interface VideoExportOptions {
  resolveBlob: (page: Page) => Promise<Blob | undefined>;
  msPerPage?: number;
  width?: number;
  height?: number;
  signal?: AbortSignal;
  onProgress?: (percent: number, label: string) => void;
}

function drawContained(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  destW: number,
  destH: number,
  alpha: number,
): void {
  if (srcW <= 0 || srcH <= 0) return;
  const scale = Math.min(destW / srcW, destH / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const x = (destW - drawW) / 2;
  const y = (destH - drawH) / 2;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(source, x, y, drawW, drawH);
  ctx.restore();
}

function drawCaptionOverlay(
  ctx: CanvasRenderingContext2D,
  page: Page,
  pageIndex: number,
  total: number,
  w: number,
  h: number,
): void {
  const title = page.captionTitle || page.asset.fileName;
  const sub = [page.chapter, page.dateTaken, page.location].filter(Boolean).join(' · ');

  const grad = ctx.createLinearGradient(0, h - 120, 0, h);
  grad.addColorStop(0, 'rgba(9, 13, 20, 0)');
  grad.addColorStop(1, 'rgba(9, 13, 20, 0.85)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, h - 120, w, 120);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 28px Georgia, serif';
  ctx.fillText(title, 36, h - 52);

  if (sub) {
    ctx.fillStyle = '#fde68a';
    ctx.font = '500 16px system-ui, sans-serif';
    ctx.fillText(sub, 36, h - 24);
  }

  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.font = '600 15px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${pageIndex + 1} / ${total}`, w - 36, h - 26);
  ctx.textAlign = 'left';
}

export async function exportAlbumToVideo(album: Album, options: VideoExportOptions): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Export vidéo non supporté par ce navigateur (MediaRecorder absent).');
  }

  const width = options.width ?? 1280;
  const height = options.height ?? 720;
  const msPerPage = options.msPerPage ?? 2200;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof canvas.captureStream !== 'function') {
    throw new Error('Capture vidéo Canvas non supportée par ce navigateur.');
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : MediaRecorder.isTypeSupported('video/webm')
      ? 'video/webm'
      : '';

  const stream = canvas.captureStream(30);
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType || recorder.mimeType || 'video/webm' }));
    };
    recorder.onerror = () => reject(new Error('Erreur lors de l’encodage vidéo.'));
  });

  recorder.start();

  try {
    const total = album.pages.length;
    for (let i = 0; i < total; i += 1) {
      if (options.signal?.aborted) {
        throw new Error('Export vidéo annulé.');
      }

      const page = album.pages[i];
      if (!page) continue;
      options.onProgress?.(
        Math.round((i / Math.max(1, total)) * 95),
        `Rendu page ${i + 1}/${total}…`,
      );

      const blob = await options.resolveBlob(page);
      if (!blob) continue;

      if (page.asset.kind === 'image') {
        const url = URL.createObjectURL(blob);
        try {
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const elImg = new Image();
            elImg.onload = () => resolve(elImg);
            elImg.onerror = () => reject(new Error('Image illisible'));
            elImg.src = url;
          });

          const steps = 10;
          for (let s = 1; s <= steps; s += 1) {
            ctx.fillStyle = '#090d14';
            ctx.fillRect(0, 0, width, height);
            drawContained(ctx, img, img.naturalWidth, img.naturalHeight, width, height, s / steps);
            drawCaptionOverlay(ctx, page, i, total, width, height);
            await new Promise((r) => setTimeout(r, 35));
          }
          await new Promise((r) => setTimeout(r, Math.max(200, msPerPage - 350)));
        } catch {
          // Passe à la page suivante si une image échoue
        } finally {
          URL.revokeObjectURL(url);
        }
      } else {
        ctx.fillStyle = '#090d14';
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = '#fde68a';
        ctx.font = '600 28px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText(`Vidéo : ${page.captionTitle || page.asset.fileName}`, width / 2, height / 2);
        ctx.textAlign = 'left';
        drawCaptionOverlay(ctx, page, i, total, width, height);
        await new Promise((r) => setTimeout(r, msPerPage));
      }
    }
  } finally {
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    for (const track of stream.getTracks()) track.stop();
  }

  options.onProgress?.(100, 'Export vidéo terminé');
  return stopPromise;
}
