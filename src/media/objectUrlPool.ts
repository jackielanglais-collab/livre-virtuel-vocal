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
    const existing = this.urls.get(item.id);
    if (existing) {
      return existing;
    }

    const created = this.adapter.createObjectURL(item.file);
    this.urls.set(item.id, created);
    return created;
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

    for (const [id, url] of this.urls.entries()) {
      if (!keepIds.has(id)) {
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
