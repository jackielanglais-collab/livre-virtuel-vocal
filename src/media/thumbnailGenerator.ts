export interface ExtractedMediaMetadata {
  width?: number;
  height?: number;
  durationSec?: number;
  thumbnail?: Blob;
  dominantColor?: string;
}

const THUMBNAIL_MAX_PX = 320;
const VIDEO_METADATA_TIMEOUT_MS = 3000;

function rgbToSafeAmbientHsl(r: number, g: number, b: number): string {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === rn) {
      h = ((gn - bn) / delta) % 6;
    } else if (max === gn) {
      h = (bn - rn) / delta + 2;
    } else {
      h = (rn - gn) / delta + 4;
    }
    h *= 60;
    if (h < 0) h += 360;
  }

  const l = (max + min) / 2;
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
  const safeSat = Math.round(Math.min(48, Math.max(18, s * 65)));
  const safeLight = 16; // Garantit un contraste WCAG AA avec le texte clair
  return `hsl(${Math.round(h)}, ${safeSat}%, ${safeLight}%)`;
}

function sampleDominantColor(ctx: CanvasRenderingContext2D, width: number, height: number): string {
  const sampleSize = 16;
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = sampleSize;
  tmpCanvas.height = sampleSize;
  const tmpCtx = tmpCanvas.getContext('2d');
  if (!tmpCtx) {
    return 'hsl(220, 32%, 16%)';
  }
  tmpCtx.drawImage(ctx.canvas, 0, 0, width, height, 0, 0, sampleSize, sampleSize);
  const pixels = tmpCtx.getImageData(0, 0, sampleSize, sampleSize).data;

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let count = 0;

  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3] ?? 255;
    if (a < 128) continue;
    sumR += pixels[i] ?? 0;
    sumG += pixels[i + 1] ?? 0;
    sumB += pixels[i + 2] ?? 0;
    count += 1;
  }

  if (count === 0) {
    return 'hsl(220, 32%, 16%)';
  }
  return rgbToSafeAmbientHsl(sumR / count, sumG / count, sumB / count);
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.78): Promise<Blob | undefined> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(undefined);
      return;
    }
    try {
      canvas.toBlob((blob) => resolve(blob ?? undefined), 'image/jpeg', quality);
    } catch {
      resolve(undefined);
    }
  });
}

function computeThumbnailSize(
  naturalW: number,
  naturalH: number,
): { width: number; height: number } {
  if (naturalW <= 0 || naturalH <= 0) {
    return { width: THUMBNAIL_MAX_PX, height: Math.round(THUMBNAIL_MAX_PX * 0.66) };
  }
  const scale = Math.min(1, THUMBNAIL_MAX_PX / Math.max(naturalW, naturalH));
  return {
    width: Math.max(1, Math.round(naturalW * scale)),
    height: Math.max(1, Math.round(naturalH * scale)),
  };
}

export async function generateImageMetadata(blob: Blob): Promise<ExtractedMediaMetadata> {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return {};
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      const timeoutId = setTimeout(() => {
        img.onload = null;
        img.onerror = null;
        reject(new Error('Délai de décodage image dépassé'));
      }, VIDEO_METADATA_TIMEOUT_MS);
      img.onload = () => {
        clearTimeout(timeoutId);
        resolve(img);
      };
      img.onerror = () => {
        clearTimeout(timeoutId);
        reject(new Error('Image illisible'));
      };
      img.src = objectUrl;
    });

    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    const thumbSize = computeThumbnailSize(width, height);

    const canvas = document.createElement('canvas');
    canvas.width = thumbSize.width;
    canvas.height = thumbSize.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { width, height };
    }

    ctx.drawImage(image, 0, 0, thumbSize.width, thumbSize.height);
    let dominantColor: string | undefined;
    try {
      dominantColor = sampleDominantColor(ctx, thumbSize.width, thumbSize.height);
    } catch {
      dominantColor = undefined;
    }
    const thumbnail = await canvasToJpegBlob(canvas);

    return { width, height, thumbnail, dominantColor };
  } catch {
    return {};
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function generateVideoMetadata(blob: Blob): Promise<ExtractedMediaMetadata> {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return {};
  }

  const objectUrl = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';

  try {
    const loaded = await new Promise<boolean>((resolve) => {
      const timeoutId = setTimeout(() => resolve(false), VIDEO_METADATA_TIMEOUT_MS);

      const cleanup = (ok: boolean) => {
        clearTimeout(timeoutId);
        video.onloadedmetadata = null;
        video.onseeked = null;
        video.onerror = null;
        resolve(ok);
      };

      video.onerror = () => cleanup(false);
      video.onloadedmetadata = () => {
        const targetTime =
          Number.isFinite(video.duration) && video.duration > 0.2
            ? Math.min(0.25, video.duration / 4)
            : 0;
        video.onseeked = () => cleanup(true);
        try {
          video.currentTime = targetTime;
        } catch {
          cleanup(true);
        }
      };
      video.src = objectUrl;
    });

    if (!loaded) {
      return {};
    }

    const width = video.videoWidth || undefined;
    const height = video.videoHeight || undefined;
    const durationSec = Number.isFinite(video.duration) ? video.duration : undefined;

    if (!width || !height) {
      return { durationSec };
    }

    const thumbSize = computeThumbnailSize(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = thumbSize.width;
    canvas.height = thumbSize.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { width, height, durationSec };
    }

    ctx.drawImage(video, 0, 0, thumbSize.width, thumbSize.height);
    let dominantColor: string | undefined;
    try {
      dominantColor = sampleDominantColor(ctx, thumbSize.width, thumbSize.height);
    } catch {
      dominantColor = undefined;
    }
    const thumbnail = await canvasToJpegBlob(canvas);

    return { width, height, durationSec, thumbnail, dominantColor };
  } catch {
    return {};
  } finally {
    video.removeAttribute('src');
    if (typeof video.load === 'function') {
      try {
        video.load();
      } catch {
        // Ignorer dans les environnements limités
      }
    }
    URL.revokeObjectURL(objectUrl);
  }
}
