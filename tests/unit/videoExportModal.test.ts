import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VideoExportModal } from '../../src/ui/videoExportModal';

describe('VideoExportModal', () => {
  let backdrop: HTMLElement;
  let modal: VideoExportModal;
  let urlCounter = 0;
  let createObjectURLSpy: ReturnType<typeof vi.spyOn>;
  let revokeObjectURLSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    urlCounter = 0;
    backdrop = document.createElement('div');
    backdrop.className = 'hidden';
    document.body.appendChild(backdrop);

    createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      urlCounter += 1;
      return `blob:mock-video-${urlCounter}`;
    });
    revokeObjectURLSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    modal = new VideoExportModal(backdrop);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    backdrop.remove();
  });

  it('est fermé initialement', () => {
    expect(modal.isOpen()).toBe(false);
    expect(backdrop.classList.contains('hidden')).toBe(true);
    expect(backdrop.children.length).toBe(0);
  });

  it('affiche le lecteur vidéo, les métadonnées et le lien persistant sans révocation automatique', () => {
    vi.useFakeTimers();
    const blob = new Blob([new Uint8Array(2048)], { type: 'video/webm' });

    modal.open(blob, 'mon_album.webm', { autoDownload: false });

    expect(modal.isOpen()).toBe(true);
    expect(backdrop.classList.contains('hidden')).toBe(false);
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);

    const dialog = backdrop.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-modal')).toBe('true');

    const video = backdrop.querySelector('video');
    expect(video).not.toBeNull();
    expect(video?.controls).toBe(true);
    expect(video?.getAttribute('src')).toBe('blob:mock-video-1');

    expect(backdrop.textContent).toContain('mon_album.webm');
    expect(backdrop.textContent).toContain('2,0 Ko');
    expect(backdrop.textContent).toContain('video/webm');

    const downloadLink = backdrop.querySelector('a[download="mon_album.webm"]');
    expect(downloadLink).not.toBeNull();
    expect(downloadLink?.getAttribute('href')).toBe('blob:mock-video-1');

    vi.advanceTimersByTime(3000);
    expect(revokeObjectURLSpy).not.toHaveBeenCalled();
  });

  it('révoque l’URL précédente lors d’une réouverture', () => {
    const first = new Blob([new Uint8Array(512)], { type: 'video/webm' });
    const second = new Blob([new Uint8Array(1024)], { type: 'video/webm' });

    modal.open(first, 'premier.webm', { autoDownload: false });
    modal.open(second, 'second.webm', { autoDownload: false });

    expect(revokeObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-video-1');
    expect(backdrop.querySelector('video')?.getAttribute('src')).toBe('blob:mock-video-2');
    expect(backdrop.textContent).toContain('second.webm');
  });

  it('ferme et nettoie correctement via bouton Fermer, clic sur le fond et destroy()', () => {
    const blob = new Blob([new Uint8Array(128)], { type: 'video/webm' });

    modal.open(blob, 'a.webm', { autoDownload: false });
    const closeBtn = backdrop.querySelector('button[aria-label="Fermer l’aperçu vidéo"]');
    expect(closeBtn).not.toBeNull();
    (closeBtn as HTMLButtonElement).click();

    expect(modal.isOpen()).toBe(false);
    expect(backdrop.classList.contains('hidden')).toBe(true);
    expect(backdrop.children.length).toBe(0);
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-video-1');

    modal.open(blob, 'b.webm', { autoDownload: false });
    backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(modal.isOpen()).toBe(false);
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-video-2');

    modal.open(blob, 'c.webm', { autoDownload: false });
    modal.destroy();
    expect(modal.isOpen()).toBe(false);
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-video-3');
  });

  it('déclenche le téléchargement initial quand autoDownload vaut true en gardant le lien actif', () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const blob = new Blob([new Uint8Array(256)], { type: 'video/webm' });

    modal.open(blob, 'auto.webm', { autoDownload: true });

    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURLSpy).not.toHaveBeenCalled();
  });
});
