import type { ExifMetadata, Page } from '../types';

const monthYearFormatter = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
});

const fullDateFormatter = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function capitalize(str: string): string {
  return str.length > 0 ? str.charAt(0).toUpperCase() + str.slice(1) : str;
}

export function formatExifDate(date: Date): string {
  return fullDateFormatter.format(date);
}

export function formatMonthYearChapter(date: Date): string {
  return capitalize(monthYearFormatter.format(date));
}

export async function extractExifMetadata(blob: Blob): Promise<ExifMetadata | undefined> {
  try {
    const exifrModule = await import('exifr');
    const parse = exifrModule.default?.parse ?? exifrModule.parse;
    if (typeof parse !== 'function') {
      return undefined;
    }

    const parsed = (await parse(blob, {
      pick: ['DateTimeOriginal', 'CreateDate', 'Make', 'Model', 'latitude', 'longitude'],
    })) as
      | {
          DateTimeOriginal?: unknown;
          CreateDate?: unknown;
          Make?: unknown;
          Model?: unknown;
          latitude?: unknown;
          longitude?: unknown;
        }
      | undefined;

    if (!parsed) return undefined;

    const rawDate = parsed.DateTimeOriginal ?? parsed.CreateDate;
    const validDate =
      rawDate instanceof Date && !Number.isNaN(rawDate.getTime()) ? rawDate : undefined;

    const cameraParts = [
      typeof parsed.Make === 'string' ? parsed.Make.trim() : '',
      typeof parsed.Model === 'string' ? parsed.Model.trim() : '',
    ].filter(Boolean);

    const latitude =
      typeof parsed.latitude === 'number' && Number.isFinite(parsed.latitude)
        ? parsed.latitude
        : undefined;
    const longitude =
      typeof parsed.longitude === 'number' && Number.isFinite(parsed.longitude)
        ? parsed.longitude
        : undefined;

    const meta: ExifMetadata = {
      isoDate: validDate?.toISOString(),
      dateTaken: validDate ? formatExifDate(validDate) : undefined,
      camera: cameraParts.length > 0 ? cameraParts.join(' ') : undefined,
      latitude,
      longitude,
      locationLabel:
        latitude !== undefined && longitude !== undefined
          ? `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`
          : undefined,
    };

    if (!meta.isoDate && !meta.camera && !meta.locationLabel) {
      return undefined;
    }
    return meta;
  } catch {
    return undefined;
  }
}

export function buildChronologicalChapters(pages: readonly Page[]): Page[] {
  const withDates = pages.map((page, originalIndex) => {
    const iso = page.exif?.isoDate;
    const parsedTime = iso ? Date.parse(iso) : Number.NaN;
    const timestamp = Number.isFinite(parsedTime) ? parsedTime : page.asset.lastModified;
    return { page, originalIndex, timestamp };
  });

  withDates.sort((a, b) => {
    if (a.timestamp !== b.timestamp) return a.timestamp - b.timestamp;
    return a.originalIndex - b.originalIndex;
  });

  return withDates.map(({ page, timestamp }, idx) => {
    const d = new Date(timestamp);
    const chapter = Number.isNaN(d.getTime()) ? 'Archives' : formatMonthYearChapter(d);
    return {
      ...page,
      order: idx,
      chapter,
      dateTaken: page.dateTaken ?? (Number.isNaN(d.getTime()) ? undefined : formatExifDate(d)),
    };
  });
}
