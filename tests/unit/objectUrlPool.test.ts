import { describe, expect, it, vi } from 'vitest';

import { ObjectUrlPool } from '../../src/media/objectUrlPool';
import type { MediaItem } from '../../src/types';

function makeItem(id: string): MediaItem {
  return {
    id,
    file: new File(['x'], `${id}.jpg`, { type: 'image/jpeg' }),
    fileName: `${id}.jpg`,
    mimeType: 'image/jpeg',
    kind: 'image',
    sizeBytes: 1,
    lastModified: 0,
  };
}

describe('ObjectUrlPool', () => {
  it('crée les URLs à la demande et les met en cache par identifiant', () => {
    let seq = 0;
    const createObjectURL = vi.fn(() => `blob:test-${++seq}`);
    const revokeObjectURL = vi.fn();
    const pool = new ObjectUrlPool({ createObjectURL, revokeObjectURL });
    const item = makeItem('a');

    expect(pool.getUrl(item)).toBe('blob:test-1');
    expect(pool.getUrl(item)).toBe('blob:test-1');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(pool.size).toBe(1);
  });

  it('révoque uniquement les URLs sorties de la fenêtre glissante', () => {
    const createObjectURL = vi.fn((blob: Blob) => `blob:${(blob as File).name}`);
    const revokeObjectURL = vi.fn();
    const pool = new ObjectUrlPool({ createObjectURL, revokeObjectURL });
    const items = ['p0', 'p1', 'p2', 'p3', 'p4'].map(makeItem);

    items.forEach((item) => pool.getUrl(item));
    expect(pool.size).toBe(5);

    pool.syncWindow(items, 2, 1);

    expect(pool.size).toBe(3);
    expect(revokeObjectURL).toHaveBeenCalledTimes(2);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:p0.jpg');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:p4.jpg');
  });

  it('libère toutes les URLs lors de revokeAll ou si la liste est vide', () => {
    const createObjectURL = vi.fn((blob: Blob) => `blob:${(blob as File).name}`);
    const revokeObjectURL = vi.fn();
    const pool = new ObjectUrlPool({ createObjectURL, revokeObjectURL });
    const items = [makeItem('a'), makeItem('b')];

    items.forEach((item) => pool.getUrl(item));
    pool.revokeAll();
    expect(pool.size).toBe(0);
    expect(revokeObjectURL).toHaveBeenCalledTimes(2);

    items.forEach((item) => pool.getUrl(item));
    pool.syncWindow([], 0, 1);
    expect(pool.size).toBe(0);
    expect(revokeObjectURL).toHaveBeenCalledTimes(4);
  });

  it('retourne undefined ou l’URL en cache via peekUrl sans créer de nouvelle URL', () => {
    const createObjectURL = vi.fn((blob: Blob) => `blob:${(blob as File).name}`);
    const revokeObjectURL = vi.fn();
    const pool = new ObjectUrlPool({ createObjectURL, revokeObjectURL });
    const item = makeItem('cached');

    expect(pool.peekUrl(item.id)).toBeUndefined();
    expect(createObjectURL).not.toHaveBeenCalled();

    const created = pool.getUrl(item);
    expect(pool.peekUrl(item.id)).toBe(created);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
  });
});
