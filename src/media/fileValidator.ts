import type { MediaItem, MediaKind } from '../types';

export const IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
  '.gif',
  '.bmp',
]);

export const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.mov', '.ogv', '.m4v']);
export const PDF_EXTENSIONS = new Set(['.pdf']);
export const ZIP_EXTENSIONS = new Set(['.zip']);
export const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.webm']);

const EXTENSION_MIME_FALLBACK: Readonly<Record<string, string>> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogv': 'video/ogg',
  '.m4v': 'video/mp4',
};

const naturalCollator = new Intl.Collator('fr', {
  numeric: true,
  sensitivity: 'base',
});

let idCounter = 0;

function extractExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf('.');
  if (dotIndex < 0) return '';
  return fileName.slice(dotIndex).toLowerCase();
}

function createMediaId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  idCounter += 1;
  return `media-${Date.now()}-${idCounter}`;
}

export function detectMediaKind(file: Pick<File, 'name' | 'type'>): MediaKind | null {
  const mime = file.type.trim().toLowerCase();

  if (mime.startsWith('image/')) {
    return 'image';
  }
  if (mime.startsWith('video/')) {
    return 'video';
  }
  if (mime !== '' && mime !== 'application/octet-stream') {
    return null;
  }

  const ext = extractExtension(file.name);
  if (IMAGE_EXTENSIONS.has(ext)) {
    return 'image';
  }
  if (VIDEO_EXTENSIONS.has(ext)) {
    return 'video';
  }

  return null;
}

export function isPdfFile(file: Pick<File, 'name' | 'type'>): boolean {
  const mime = file.type.trim().toLowerCase();
  if (mime === 'application/pdf') return true;
  return PDF_EXTENSIONS.has(extractExtension(file.name));
}

export function isZipFile(file: Pick<File, 'name' | 'type'>): boolean {
  const mime = file.type.trim().toLowerCase();
  if (mime === 'application/zip' || mime === 'application/x-zip-compressed') return true;
  return ZIP_EXTENSIONS.has(extractExtension(file.name));
}

export function isAudioFile(file: Pick<File, 'name' | 'type'>): boolean {
  const mime = file.type.trim().toLowerCase();
  if (mime.startsWith('audio/')) return true;
  return AUDIO_EXTENSIONS.has(extractExtension(file.name));
}

export function sortMediaItemsNaturally(items: readonly MediaItem[]): MediaItem[] {
  return [...items].sort((a, b) => naturalCollator.compare(a.fileName, b.fileName));
}

export interface ValidationResult {
  valid: MediaItem[];
  rejected: File[];
}

export function validateMediaFiles(
  files: Iterable<File>,
  options: { sortNaturally?: boolean } = {},
): ValidationResult {
  const { sortNaturally = true } = options;
  const valid: MediaItem[] = [];
  const rejected: File[] = [];

  for (const file of files) {
    const kind = detectMediaKind(file);
    if (!kind) {
      rejected.push(file);
      continue;
    }

    const ext = extractExtension(file.name);
    const mimeType =
      file.type.trim() !== '' && file.type.trim().toLowerCase() !== 'application/octet-stream'
        ? file.type
        : (EXTENSION_MIME_FALLBACK[ext] ?? (kind === 'image' ? 'image/*' : 'video/*'));

    valid.push({
      id: createMediaId(),
      file,
      fileName: file.name,
      mimeType,
      kind,
      sizeBytes: file.size,
      lastModified: file.lastModified,
    });
  }

  return {
    valid: sortNaturally ? sortMediaItemsNaturally(valid) : valid,
    rejected,
  };
}
