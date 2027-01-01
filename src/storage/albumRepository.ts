import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

import {
  DEFAULT_APP_SETTINGS,
  type Album,
  type AlbumSummary,
  type AppSettings,
  type VoiceTemplate,
} from '../types';

export const DEFAULT_DB_NAME = 'livre-virtuel-vocal';
const DB_VERSION = 1;

interface StoredBlobRecord {
  data: ArrayBuffer;
  type: string;
}

type PersistedBlobValue = Blob | StoredBlobRecord;

interface LivreVirtuelSchema extends DBSchema {
  albums: {
    key: string;
    value: Album;
  };
  blobs: {
    key: string;
    value: PersistedBlobValue;
  };
  thumbnails: {
    key: string;
    value: PersistedBlobValue;
  };
  voiceNotes: {
    key: string;
    value: PersistedBlobValue;
  };
  voiceTemplates: {
    key: string;
    value: VoiceTemplate[];
  };
  settings: {
    key: string;
    value: AppSettings;
  };
}

export type StorageWriteResult =
  { ok: true } | { ok: false; quotaExceeded: boolean; error: unknown };

export interface StorageEstimateInfo {
  usageBytes?: number;
  quotaBytes?: number;
}

function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String(err.name) : '';
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

export class AlbumRepository {
  private readonly dbName: string;
  private dbPromise: Promise<IDBPDatabase<LivreVirtuelSchema>> | null = null;

  constructor(dbName = DEFAULT_DB_NAME) {
    this.dbName = dbName;
  }

  private getDb(): Promise<IDBPDatabase<LivreVirtuelSchema>> {
    if (!this.dbPromise) {
      this.dbPromise = openDB<LivreVirtuelSchema>(this.dbName, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('albums')) {
            db.createObjectStore('albums', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('blobs')) {
            db.createObjectStore('blobs');
          }
          if (!db.objectStoreNames.contains('thumbnails')) {
            db.createObjectStore('thumbnails');
          }
          if (!db.objectStoreNames.contains('voiceNotes')) {
            db.createObjectStore('voiceNotes');
          }
          if (!db.objectStoreNames.contains('voiceTemplates')) {
            db.createObjectStore('voiceTemplates');
          }
          if (!db.objectStoreNames.contains('settings')) {
            db.createObjectStore('settings');
          }
        },
      });
    }
    return this.dbPromise;
  }

  async listAlbums(): Promise<AlbumSummary[]> {
    const db = await this.getDb();
    const albums = await db.getAll('albums');
    return albums
      .map((album) => ({
        id: album.id,
        title: album.title,
        coverPageId: album.coverPageId,
        pageCount: album.pages.length,
        lastReadPageIndex: album.lastReadPageIndex,
        createdAt: album.createdAt,
        updatedAt: album.updatedAt,
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getAlbum(id: string): Promise<Album | undefined> {
    const db = await this.getDb();
    return db.get('albums', id);
  }

  async saveAlbum(album: Album): Promise<StorageWriteResult> {
    try {
      const db = await this.getDb();
      await db.put('albums', album);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        quotaExceeded: isQuotaExceededError(error),
        error,
      };
    }
  }

  async deleteAlbum(id: string): Promise<void> {
    const db = await this.getDb();
    const target = await db.get('albums', id);
    if (!target) return;

    const allAlbums = await db.getAll('albums');
    const otherBlobKeys = new Set<string>();
    const otherThumbKeys = new Set<string>();
    const otherNoteKeys = new Set<string>();

    for (const album of allAlbums) {
      if (album.id === id) continue;
      for (const page of album.pages) {
        otherBlobKeys.add(page.asset.blobKey);
        if (page.asset.thumbnailKey) otherThumbKeys.add(page.asset.thumbnailKey);
        if (page.voiceNoteKey) otherNoteKeys.add(page.voiceNoteKey);
      }
    }

    const tx = db.transaction(['albums', 'blobs', 'thumbnails', 'voiceNotes'], 'readwrite');
    await tx.objectStore('albums').delete(id);

    for (const page of target.pages) {
      if (!otherBlobKeys.has(page.asset.blobKey)) {
        await tx.objectStore('blobs').delete(page.asset.blobKey);
      }
      if (page.asset.thumbnailKey && !otherThumbKeys.has(page.asset.thumbnailKey)) {
        await tx.objectStore('thumbnails').delete(page.asset.thumbnailKey);
      }
      if (page.voiceNoteKey && !otherNoteKeys.has(page.voiceNoteKey)) {
        await tx.objectStore('voiceNotes').delete(page.voiceNoteKey);
      }
    }

    await tx.done;
  }

  async putBlob(key: string, blob: Blob): Promise<StorageWriteResult> {
    return this.putKeyedBlob('blobs', key, blob);
  }

  async getBlob(key: string): Promise<Blob | undefined> {
    return this.getKeyedBlob('blobs', key);
  }

  async deleteBlob(key: string): Promise<void> {
    const db = await this.getDb();
    await db.delete('blobs', key);
  }

  async putThumbnail(key: string, blob: Blob): Promise<StorageWriteResult> {
    return this.putKeyedBlob('thumbnails', key, blob);
  }

  async getThumbnail(key: string): Promise<Blob | undefined> {
    return this.getKeyedBlob('thumbnails', key);
  }

  async deleteThumbnail(key: string): Promise<void> {
    const db = await this.getDb();
    await db.delete('thumbnails', key);
  }

  async putVoiceNote(key: string, blob: Blob): Promise<StorageWriteResult> {
    return this.putKeyedBlob('voiceNotes', key, blob);
  }

  async getVoiceNote(key: string): Promise<Blob | undefined> {
    return this.getKeyedBlob('voiceNotes', key);
  }

  async deleteVoiceNote(key: string): Promise<void> {
    const db = await this.getDb();
    await db.delete('voiceNotes', key);
  }

  async getVoiceTemplates(): Promise<VoiceTemplate[]> {
    const db = await this.getDb();
    return (await db.get('voiceTemplates', 'default')) ?? [];
  }

  async saveVoiceTemplates(templates: VoiceTemplate[]): Promise<StorageWriteResult> {
    try {
      const db = await this.getDb();
      await db.put('voiceTemplates', templates, 'default');
      return { ok: true };
    } catch (error) {
      return { ok: false, quotaExceeded: isQuotaExceededError(error), error };
    }
  }

  async getSettings(): Promise<AppSettings> {
    const db = await this.getDb();
    const saved = await db.get('settings', 'app');
    return saved ? { ...DEFAULT_APP_SETTINGS, ...saved } : { ...DEFAULT_APP_SETTINGS };
  }

  async saveSettings(settings: AppSettings): Promise<StorageWriteResult> {
    try {
      const db = await this.getDb();
      await db.put('settings', settings, 'app');
      return { ok: true };
    } catch (error) {
      return { ok: false, quotaExceeded: isQuotaExceededError(error), error };
    }
  }

  async clearAll(): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(
      ['albums', 'blobs', 'thumbnails', 'voiceNotes', 'voiceTemplates', 'settings'],
      'readwrite',
    );
    await Promise.all([
      tx.objectStore('albums').clear(),
      tx.objectStore('blobs').clear(),
      tx.objectStore('thumbnails').clear(),
      tx.objectStore('voiceNotes').clear(),
      tx.objectStore('voiceTemplates').clear(),
      tx.objectStore('settings').clear(),
    ]);
    await tx.done;
  }

  async estimateStorage(): Promise<StorageEstimateInfo> {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
      return {};
    }
    try {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: est.usage,
        quotaBytes: est.quota,
      };
    } catch {
      return {};
    }
  }

  async close(): Promise<void> {
    if (this.dbPromise) {
      const db = await this.dbPromise;
      db.close();
      this.dbPromise = null;
    }
  }

  private async putKeyedBlob(
    storeName: 'blobs' | 'thumbnails' | 'voiceNotes',
    key: string,
    blob: Blob,
  ): Promise<StorageWriteResult> {
    try {
      const db = await this.getDb();
      const data = await blob.arrayBuffer();
      const record: StoredBlobRecord = { data, type: blob.type || 'application/octet-stream' };
      await db.put(storeName, record, key);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        quotaExceeded: isQuotaExceededError(error),
        error,
      };
    }
  }

  private async getKeyedBlob(
    storeName: 'blobs' | 'thumbnails' | 'voiceNotes',
    key: string,
  ): Promise<Blob | undefined> {
    const db = await this.getDb();
    const raw = await db.get(storeName, key);
    if (!raw) return undefined;
    if (raw instanceof Blob) return raw;
    return new Blob([raw.data], { type: raw.type || 'application/octet-stream' });
  }
}
