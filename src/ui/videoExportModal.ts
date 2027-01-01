import { clearChildren, createSvgIcon, el, formatBytes } from './dom';

const ICONS = {
  close: 'M6 18L18 6M6 6l12 12',
  download: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3',
} as const;

export interface VideoExportModalOptions {
  autoDownload?: boolean;
}

export class VideoExportModal {
  private readonly backdrop: HTMLElement;
  private currentUrl: string | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private openState = false;

  constructor(backdrop: HTMLElement) {
    this.backdrop = backdrop;
    this.backdrop.addEventListener('click', (event) => {
      if (event.target === this.backdrop) {
        this.close();
      }
    });
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(blob: Blob, fileName: string, options: VideoExportModalOptions = {}): void {
    this.teardownMediaAndUrl();

    const url = URL.createObjectURL(blob);
    this.currentUrl = url;

    const titleEl = el('h2', {
      className: 'font-serif text-base sm:text-lg font-semibold text-slate-50',
      text: 'Export vidéo WebM prêt',
      attrs: { id: 'videoExportModalTitle' },
    });

    const headerCloseBtn = el(
      'button',
      {
        className: 'control-btn p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer',
        ariaLabel: 'Fermer l’aperçu vidéo',
      },
      [createSvgIcon(ICONS.close, 'w-5 h-5')],
    );
    headerCloseBtn.addEventListener('click', () => this.close());

    const header = el(
      'div',
      {
        className:
          'shrink-0 px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2',
      },
      [titleEl, headerCloseBtn],
    );

    const videoEl = el('video', {
      className: 'w-full max-h-[50dvh] rounded-xl bg-black border border-white/10',
      ariaLabel: 'Aperçu de la vidéo exportée',
      attrs: { preload: 'metadata', src: url },
    });
    videoEl.controls = true;
    videoEl.playsInline = true;
    this.videoEl = videoEl;

    const metaBar = el(
      'div',
      {
        className:
          'flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 bg-slate-900/70 border border-white/10 rounded-xl px-3 py-2',
      },
      [
        el('span', { className: 'font-medium text-slate-100 truncate', text: fileName }),
        el('span', {
          className: 'text-amber-300 font-mono shrink-0',
          text: `${formatBytes(blob.size)} · ${blob.type || 'video/webm'}`,
        }),
      ],
    );

    const tipEl = el('p', {
      className: 'text-xs text-slate-400',
      text: 'Si le téléchargement automatique est bloqué (aperçu intégré), cliquez sur « Télécharger » ci-dessous ou faites un clic droit sur la vidéo → « Enregistrer la vidéo sous… ».',
    });

    const body = el('div', { className: 'p-4 space-y-3 overflow-y-auto' }, [
      videoEl,
      metaBar,
      tipEl,
    ]);

    const downloadLink = el(
      'a',
      {
        className:
          'control-btn bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold px-3.5 py-2 rounded-xl text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer',
        attrs: { href: url, download: fileName },
      },
      [createSvgIcon(ICONS.download, 'w-4 h-4'), el('span', { text: 'Télécharger (.webm)' })],
    );

    const openTabLink = el('a', {
      className:
        'control-btn bg-slate-800 hover:bg-slate-700 text-slate-100 border border-white/10 px-3 py-2 rounded-xl text-xs sm:text-sm cursor-pointer',
      text: 'Ouvrir dans un onglet',
      attrs: { href: url, target: '_blank', rel: 'noopener noreferrer' },
    });

    const footerCloseBtn = el('button', {
      className:
        'control-btn bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-2 rounded-xl text-xs sm:text-sm cursor-pointer',
      text: 'Fermer',
    });
    footerCloseBtn.addEventListener('click', () => this.close());

    const footer = el(
      'div',
      {
        className:
          'shrink-0 px-4 py-3 border-t border-white/10 flex flex-wrap items-center justify-end gap-2',
      },
      [downloadLink, openTabLink, footerCloseBtn],
    );

    const panel = el(
      'div',
      {
        className:
          'glass-panel w-full max-w-2xl rounded-2xl border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]',
        attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'videoExportModalTitle' },
      },
      [header, body, footer],
    );

    clearChildren(this.backdrop);
    this.backdrop.appendChild(panel);
    this.backdrop.classList.remove('hidden');
    this.openState = true;

    if (options.autoDownload !== false) {
      try {
        downloadLink.click();
      } catch {
        // Ignorer les erreurs en iframe sandboxée ou hors navigateur
      }
    }
  }

  close(): void {
    this.teardownMediaAndUrl();
    clearChildren(this.backdrop);
    this.backdrop.classList.add('hidden');
    this.openState = false;
  }

  destroy(): void {
    this.close();
  }

  private teardownMediaAndUrl(): void {
    if (this.videoEl) {
      try {
        this.videoEl.pause();
      } catch {
        // Ignorer les erreurs de pause
      }
      this.videoEl.removeAttribute('src');
      try {
        this.videoEl.load();
      } catch {
        // Ignorer les erreurs de rechargement
      }
      this.videoEl = null;
    }
    if (this.currentUrl) {
      URL.revokeObjectURL(this.currentUrl);
      this.currentUrl = null;
    }
  }
}
