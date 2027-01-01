import { describe, expect, it } from 'vitest';

import {
  computeSpread,
  extractChapters,
  findNextChapterPage,
  reorderPages,
  rotateDeg,
  stepPage,
} from '../../src/book/pagination';
import type { Page } from '../../src/types';

function makePage(id: string, order: number, chapter?: string): Page {
  return {
    id,
    order,
    asset: {
      id: `a-${id}`,
      fileName: `${id}.jpg`,
      mimeType: 'image/jpeg',
      kind: 'image',
      sizeBytes: 10,
      lastModified: order,
      blobKey: `blob-${id}`,
    },
    chapter,
    isBookmarked: false,
    rotationDeg: 0,
  };
}

describe('pagination', () => {
  it('calcule correctement les vues simple page et double page (couverture isolée ou non)', () => {
    expect(computeSpread(0, 0, 'single')).toEqual({
      indices: [],
      label: 'Aucune page',
      isCover: false,
    });

    expect(computeSpread(5, 2, 'single')).toEqual({
      indices: [2],
      label: 'Page 3 / 5',
      isCover: false,
    });

    expect(computeSpread(5, 0, 'spread', true)).toEqual({
      indices: [0],
      label: 'Couverture — 1 / 5',
      isCover: true,
    });
    expect(computeSpread(5, 2, 'spread', true)).toEqual({
      indices: [1, 2],
      label: 'Pages 2–3 / 5',
      isCover: false,
    });
    expect(computeSpread(5, 3, 'spread', true)).toEqual({
      indices: [3, 4],
      label: 'Pages 4–5 / 5',
      isCover: false,
    });

    expect(computeSpread(5, 0, 'spread', false)).toEqual({
      indices: [0, 1],
      label: 'Pages 1–2 / 5',
      isCover: false,
    });
    expect(computeSpread(5, 4, 'spread', false)).toEqual({
      indices: [4],
      label: 'Page 5 / 5',
      isCover: false,
    });
  });

  it('avance et recule proprement dans les bornes', () => {
    expect(stepPage(0, 1, 5, 'spread', true)).toBe(1);
    expect(stepPage(1, 1, 5, 'spread', true)).toBe(3);
    expect(stepPage(3, 1, 5, 'spread', true)).toBe(4);
    expect(stepPage(3, -1, 5, 'spread', true)).toBe(1);
    expect(stepPage(1, -1, 5, 'spread', true)).toBe(0);
    expect(stepPage(0, -1, 5, 'spread', true)).toBe(0);
  });

  it('extrait les chapitres et trouve le chapitre suivant avec rebouclage', () => {
    const pages = [
      makePage('p1', 0, 'Montagnes'),
      makePage('p2', 1, 'Montagnes'),
      makePage('p3', 2, 'Océan'),
      makePage('p4', 3, 'Forêt'),
    ];

    expect(extractChapters(pages)).toEqual([
      { title: 'Montagnes', startIndex: 0, pageCount: 2 },
      { title: 'Océan', startIndex: 2, pageCount: 1 },
      { title: 'Forêt', startIndex: 3, pageCount: 1 },
    ]);

    expect(findNextChapterPage(pages, 0)).toBe(2);
    expect(findNextChapterPage(pages, 2)).toBe(3);
    expect(findNextChapterPage(pages, 3)).toBe(0);
  });

  it('réordonne les pages de façon immuable et fait pivoter par pas de 90°', () => {
    const pages = [makePage('a', 0), makePage('b', 1), makePage('c', 2)];
    const moved = reorderPages(pages, 2, 0);

    expect(moved.map((p) => `${p.id}:${p.order}`)).toEqual(['c:0', 'a:1', 'b:2']);
    expect(pages.map((p) => p.id)).toEqual(['a', 'b', 'c']);

    expect(rotateDeg(0, 90)).toBe(90);
    expect(rotateDeg(270, 90)).toBe(0);
    expect(rotateDeg(0, -90)).toBe(270);
  });
});
