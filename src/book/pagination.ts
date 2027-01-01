import type { LayoutMode, Page, RotationDeg } from '../types';
import { clamp } from '../ui/dom';

export interface SpreadView {
  indices: number[];
  label: string;
  isCover: boolean;
}

export interface ChapterSummary {
  title: string;
  startIndex: number;
  pageCount: number;
}

export function computeSpread(
  totalPages: number,
  currentIndex: number,
  layoutMode: LayoutMode,
  coverIsolated = true,
): SpreadView {
  if (totalPages <= 0) {
    return { indices: [], label: 'Aucune page', isCover: false };
  }

  const safeIndex = clamp(Math.floor(currentIndex), 0, totalPages - 1);

  if (layoutMode === 'single' || totalPages === 1) {
    return {
      indices: [safeIndex],
      label: `Page ${safeIndex + 1} / ${totalPages}`,
      isCover: safeIndex === 0 && coverIsolated,
    };
  }

  if (coverIsolated && safeIndex === 0) {
    return {
      indices: [0],
      label: `Couverture — 1 / ${totalPages}`,
      isCover: true,
    };
  }

  const offset = coverIsolated ? 1 : 0;
  const relative = safeIndex - offset;
  const left = offset + Math.floor(relative / 2) * 2;
  const right = left + 1;

  if (right < totalPages) {
    return {
      indices: [left, right],
      label: `Pages ${left + 1}–${right + 1} / ${totalPages}`,
      isCover: false,
    };
  }

  return {
    indices: [left],
    label: `Page ${left + 1} / ${totalPages}`,
    isCover: false,
  };
}

export function stepPage(
  currentIndex: number,
  direction: 1 | -1,
  totalPages: number,
  layoutMode: LayoutMode,
  coverIsolated = true,
): number {
  if (totalPages <= 0) return 0;
  const current = computeSpread(totalPages, currentIndex, layoutMode, coverIsolated);
  const firstIdx = current.indices[0] ?? 0;
  const lastIdx = current.indices[current.indices.length - 1] ?? firstIdx;

  if (direction === 1) {
    const nextRaw = lastIdx + 1;
    if (nextRaw >= totalPages) return lastIdx;
    return computeSpread(totalPages, nextRaw, layoutMode, coverIsolated).indices[0] ?? nextRaw;
  }

  const prevRaw = firstIdx - 1;
  if (prevRaw < 0) return 0;
  return computeSpread(totalPages, prevRaw, layoutMode, coverIsolated).indices[0] ?? prevRaw;
}

export function extractChapters(pages: readonly Page[]): ChapterSummary[] {
  const chapters: ChapterSummary[] = [];

  for (let i = 0; i < pages.length; i += 1) {
    const raw = pages[i]?.chapter?.trim();
    const title = raw && raw.length > 0 ? raw : 'Sans chapitre';
    const last = chapters[chapters.length - 1];
    if (last && last.title === title) {
      last.pageCount += 1;
    } else {
      chapters.push({ title, startIndex: i, pageCount: 1 });
    }
  }

  return chapters;
}

export function findNextChapterPage(pages: readonly Page[], currentIndex: number): number | null {
  const chapters = extractChapters(pages);
  if (chapters.length === 0) return null;
  if (chapters.length === 1) return chapters[0]?.startIndex ?? 0;

  const next = chapters.find((ch) => ch.startIndex > currentIndex);
  return next ? next.startIndex : (chapters[0]?.startIndex ?? 0);
}

export function reorderPages(pages: readonly Page[], fromIndex: number, toIndex: number): Page[] {
  if (
    pages.length === 0 ||
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= pages.length ||
    toIndex >= pages.length
  ) {
    return [...pages];
  }

  const copy = [...pages];
  const [moved] = copy.splice(fromIndex, 1);
  if (!moved) return [...pages];
  copy.splice(toIndex, 0, moved);

  return copy.map((page, idx) => ({
    ...page,
    order: idx,
  }));
}

export function rotateDeg(current: RotationDeg, delta: 90 | -90): RotationDeg {
  const normalized = (current + delta + 360) % 360;
  if (normalized === 90 || normalized === 180 || normalized === 270) {
    return normalized;
  }
  return 0;
}
