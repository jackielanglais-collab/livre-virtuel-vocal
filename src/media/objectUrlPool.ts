import type { MediaItem } from '../types';

export interface ObjectUrlAdapter {
  createObjectURL: (blob: Blob) => string;
  revokeObjectURL: (url: string) => void;
}

const defaultAdapter: ObjectUrlAdapter = {
  createObjectURL: (blob) => URL.createObjectURL(blob),
  revokeObjectURL: (url) => URL.revokeObjectURL(url),
};

export class ObjectUrlPool {
  private readonly urls = new Map<string, string>();
  private readonly adapter: ObjectUrlAdapter;

  constructor(adapter: ObjectUrlAdapter = defaultAdapter) {
    this.adapter = adapter;
  }

  get size(): number {
    return this.urls.size;
  }

  getUrl(item: MediaItem): string {
    return this.getBlobUrl(item.id, item.file);
  }

  getBlobUrl(key: string, blob: Blob): string {
    const existing = this.urls.get(key);
    if (existing) {
      return existing;
    }

    const created = this.adapter.createObjectURL(blob);
    this.urls.set(key, created);
    return created;
  }

  has(key: string): boolean {
    return this.urls.has(key);
  }

  peekUrl(key: string): string | undefined {
    return this.urls.get(key);
  }

  syncWindow(items: readonly MediaItem[], centerIndex: number, radius = 1): void {
    if (items.length === 0) {
      this.revokeAll();
      return;
    }

    const safeRadius = Math.max(0, Math.floor(radius));
    const keepIds = new Set<string>();
    const len = items.length;
    const normalizedCenter = ((centerIndex % len) + len) % len;

    for (let offset = -safeRadius; offset <= safeRadius; offset += 1) {
      const idx = (normalizedCenter + offset + len) % len;
      const item = items[idx];
      if (item) {
        keepIds.add(item.id);
      }
    }

    this.syncKeys(keepIds);
  }

  syncKeys(keepKeys: Iterable<string>): void {
    const allowed = keepKeys instanceof Set ? keepKeys : new Set(keepKeys);
    for (const [id, url] of this.urls.entries()) {
      if (!allowed.has(id)) {
        this.adapter.revokeObjectURL(url);
        this.urls.delete(id);
      }
    }
  }

  revokeAll(): void {
    for (const url of this.urls.values()) {
      this.adapter.revokeObjectURL(url);
    }
    this.urls.clear();
  }
}
