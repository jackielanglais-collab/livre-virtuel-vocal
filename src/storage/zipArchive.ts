import JSZip from 'jszip';

import { detectMediaKind } from '../media/fileValidator';
import { generateImageMetadata, generateVideoMetadata } from '../media/thumbnailGenerator';
import type { Album, AlbumZipManifest, AlbumZipPageEntry, Page, RotationDeg } from '../types';
import { generateId } from '../ui/dom';
import type { AlbumRepository } from './albumRepository';

const MANIFEST_FILE = 'manifest.json';

export function isSafeArchivePath(path: string): boolean {
  if (!path || path.trim() === '') return false;
  if (path.startsWith('/') || path.startsWith('\\')) return false;
  if (path.includes('\\') || path.includes('\0')) return false;
  if (/^[a-zA-Z]:/.test(path)) return false;

  const segments = path.split('/');
  for (const seg of segments) {
    if (seg === '' || seg === '.' || seg === '..') {
      return false;
    }
  }
  return true;
}

function sanitizeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? 'media';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  return cleaned.length > 0 ? cleaned.slice(0, 80) : 'media';
}

function audioExtFromMime(mimeType: string): string {
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'm4a';
  if (mimeType.includes('wav')) return 'wav';
  if (mimeType.includes('mpeg') || mimeType.includes('mp3')) return 'mp3';
  return 'webm';
}

function audioMimeFromPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  return 'audio/webm';
}

function normalizeRotation(value: unknown): RotationDeg {
  if (value === 90 || value === 180 || value === 270) return value;
  return 0;
}

export async function exportAlbumToZip(
  album: Album,
  repository: AlbumRepository,
  onProgress?: (percent: number, label: string) => void,
): Promise<Blob> {
  const zip = new JSZip();
  const entries: AlbumZipPageEntry[] = [];
  const total = Math.max(1, album.pages.length);

  for (let i = 0; i < album.pages.length; i += 1) {
    const page = album.pages[i];
    if (!page) continue;

    onProgress?.(Math.round((i / total) * 80), `Empaquetage ${i + 1}/${album.pages.length}…`);

    const blob = await repository.getBlob(page.asset.blobKey);
    if (!blob) continue;

    const safeName = sanitizeFileName(page.asset.fileName);
    const mediaPath = `media/${String(i + 1).padStart(3, '0')}_${safeName}`;
    zip.file(mediaPath, await blob.arrayBuffer());

    let voiceNotePath: string | undefined;
    if (page.voiceNoteKey) {
      const noteBlob = await repository.getVoiceNote(page.voiceNoteKey);
      if (noteBlob) {
        voiceNotePath = `audio/${sanitizeFileName(page.id)}.${audioExtFromMime(noteBlob.type)}`;
        zip.file(voiceNotePath, await noteBlob.arrayBuffer());
      }
    }

    entries.push({
      order: i,
      mediaPath,
      fileName: page.asset.fileName,
      mimeType: page.asset.mimeType,
      kind: page.asset.kind,
      sizeBytes: page.asset.sizeBytes,
      lastModified: page.asset.lastModified,
      width: page.asset.width,
      height: page.asset.height,
      durationSec: page.asset.durationSec,
      captionTitle: page.captionTitle,
      caption: page.caption,
      chapter: page.chapter,
      dateTaken: page.dateTaken,
      location: page.location,
      isBookmarked: page.isBookmarked,
      rotationDeg: page.rotationDeg,
      slideDurationMs: page.slideDurationMs,
      dominantColor: page.dominantColor,
      exif: page.exif,
      voiceNotePath,
      isCover: album.coverPageId === page.id,
    });
  }

  const manifest: AlbumZipManifest = {
    schemaVersion: 1,
    title: album.title,
    defaultSlideDurationMs: album.defaultSlideDurationMs,
    lastReadPageIndex: album.lastReadPageIndex,
    createdAt: album.createdAt,
    updatedAt: Date.now(),
    pages: entries,
  };

  zip.file(MANIFEST_FILE, JSON.stringify(manifest, null, 2));
  onProgress?.(90, 'Compression de l’archive .zip…');

  const bytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 5 },
  });
  const result = new Blob(
    [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
    {
      type: 'application/zip',
    },
  );

  onProgress?.(100, 'Archive prête');
  return result;
}

export async function importAlbumFromZip(
  zipBlob: Blob,
  repository: AlbumRepository,
  onProgress?: (percent: number, label: string) => void,
): Promise<Album> {
  onProgress?.(5, 'Lecture de l’archive .zip…');
  const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());

  // Contrôle strict de sécurité sur tous les chemins de l'archive
  for (const rawName of Object.keys(zip.files)) {
    const entry = zip.files[rawName];
    if (!entry) continue;
    const normalized = entry.dir ? rawName.replace(/\/+$/, '') : rawName;
    if (normalized === '') continue;
    if (!isSafeArchivePath(normalized)) {
      throw new Error(`Chemin d’archive non autorisé détecté : ${rawName}`);
    }
  }

  const manifestEntry = zip.file(MANIFEST_FILE);
  if (!manifestEntry) {
    throw new Error('Archive invalide : fichier manifest.json manquant.');
  }

  const manifestText = await manifestEntry.async('text');
  const manifest = JSON.parse(manifestText) as Partial<AlbumZipManifest>;

  if (manifest.schemaVersion !== 1 || !Array.isArray(manifest.pages)) {
    throw new Error('Format de manifest.json non supporté.');
  }

  const albumId = generateId('album');
  const pages: Page[] = [];
  let coverPageId: string | undefined;
  const total = Math.max(1, manifest.pages.length);

  for (let i = 0; i < manifest.pages.length; i += 1) {
    const entry = manifest.pages[i];
    if (!entry || typeof entry.mediaPath !== 'string' || !isSafeArchivePath(entry.mediaPath)) {
      throw new Error(`Chemin média invalide dans manifest.json (entrée ${i + 1}).`);
    }

    const zipMedia = zip.file(entry.mediaPath);
    if (!zipMedia) {
      continue;
    }

    const detectedKind = detectMediaKind({
      name: entry.fileName || entry.mediaPath,
      type: entry.mimeType || '',
    });
    if (!detectedKind) {
      continue;
    }

    onProgress?.(Math.round(15 + (i / total) * 80), `Import page ${i + 1}/${total}…`);

    const arrayBuf = await zipMedia.async('arraybuffer');
    const mimeType =
      entry.mimeType && entry.mimeType.trim() !== ''
        ? entry.mimeType
        : detectedKind === 'image'
          ? 'image/jpeg'
          : 'video/mp4';
    const mediaBlob = new Blob([arrayBuf], { type: mimeType });

    const pageId = generateId('page');
    const blobKey = `${albumId}:${pageId}:media`;
    await repository.putBlob(blobKey, mediaBlob);

    const extracted =
      detectedKind === 'image'
        ? await generateImageMetadata(mediaBlob)
        : await generateVideoMetadata(mediaBlob);

    let thumbnailKey: string | undefined;
    if (extracted.thumbnail) {
      thumbnailKey = `${albumId}:${pageId}:thumb`;
      await repository.putThumbnail(thumbnailKey, extracted.thumbnail);
    }

    let voiceNoteKey: string | undefined;
    if (entry.voiceNotePath) {
      if (!isSafeArchivePath(entry.voiceNotePath)) {
        throw new Error(`Chemin audio invalide dans manifest.json (entrée ${i + 1}).`);
      }
      const zipAudio = zip.file(entry.voiceNotePath);
      if (zipAudio) {
        const audioBuf = await zipAudio.async('arraybuffer');
        const audioBlob = new Blob([audioBuf], { type: audioMimeFromPath(entry.voiceNotePath) });
        voiceNoteKey = `${albumId}:${pageId}:note`;
        await repository.putVoiceNote(voiceNoteKey, audioBlob);
      }
    }

    const page: Page = {
      id: pageId,
      order: pages.length,
      asset: {
        id: generateId('asset'),
        fileName: entry.fileName || entry.mediaPath.split('/').pop() || 'media',
        mimeType,
        kind: detectedKind,
        sizeBytes: mediaBlob.size,
        lastModified: entry.lastModified || Date.now(),
        width: entry.width ?? extracted.width,
        height: entry.height ?? extracted.height,
        durationSec: entry.durationSec ?? extracted.durationSec,
        blobKey,
        thumbnailKey,
      },
      captionTitle: entry.captionTitle,
      caption: entry.caption,
      chapter: entry.chapter,
      dateTaken: entry.dateTaken,
      location: entry.location,
      isBookmarked: Boolean(entry.isBookmarked),
      rotationDeg: normalizeRotation(entry.rotationDeg),
      slideDurationMs: entry.slideDurationMs,
      dominantColor: entry.dominantColor ?? extracted.dominantColor,
      exif: entry.exif,
      voiceNoteKey,
    };

    if (entry.isCover && !coverPageId) {
      coverPageId = page.id;
    }
    pages.push(page);
  }

  if (pages.length === 0) {
    throw new Error('Aucun média valide trouvé dans l’archive .zip.');
  }

  const now = Date.now();
  const album: Album = {
    id: albumId,
    title: manifest.title?.trim() || 'Album importé',
    coverPageId: coverPageId ?? pages[0]?.id,
    pages,
    lastReadPageIndex: Math.min(Math.max(0, manifest.lastReadPageIndex ?? 0), pages.length - 1),
    defaultSlideDurationMs: manifest.defaultSlideDurationMs ?? 4000,
    createdAt: manifest.createdAt ?? now,
    updatedAt: now,
  };

  await repository.saveAlbum(album);
  onProgress?.(100, 'Import terminé');
  return album;
}
