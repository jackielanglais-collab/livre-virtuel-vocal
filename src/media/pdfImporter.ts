export interface PdfImportOptions {
  scale?: number;
  maxPages?: number;
  signal?: AbortSignal;
  onProgress?: (current: number, total: number) => void;
}

function baseNameWithoutExt(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx > 0 ? fileName.slice(0, idx) : fileName;
}

export async function importPdfAsFiles(
  file: File,
  options: PdfImportOptions = {},
): Promise<File[]> {
  const scale = options.scale ?? 1.75;
  const maxPages = options.maxPages ?? 60;

  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).href;

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const doc = await loadingTask.promise;

  const pageCount = Math.min(doc.numPages, maxPages);
  const baseName = baseNameWithoutExt(file.name);
  const output: File[] = [];

  try {
    for (let pageNum = 1; pageNum <= pageCount; pageNum += 1) {
      if (options.signal?.aborted) {
        throw new Error('Import PDF annulé.');
      }

      options.onProgress?.(pageNum, pageCount);
      const pdfPage = await doc.getPage(pageNum);
      const viewport = pdfPage.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Contexte Canvas 2D indisponible pour le rendu PDF.');
      }

      await pdfPage.render({
        canvas,
        canvasContext: ctx,
        viewport,
      }).promise;

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((b) => resolve(b), 'image/png');
      });

      if (blob) {
        output.push(
          new File([blob], `${baseName}_p${String(pageNum).padStart(2, '0')}.png`, {
            type: 'image/png',
            lastModified: file.lastModified,
          }),
        );
      }
      pdfPage.cleanup();
    }
  } finally {
    await loadingTask.destroy();
  }

  return output;
}
