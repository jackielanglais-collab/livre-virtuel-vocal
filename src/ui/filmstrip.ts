import { ObjectUrlPool } from '../media/objectUrlPool';
import type { Album, Page } from '../types';
import { clearChildren, createSvgIcon, el } from './dom';

const ICONS = {
  bookmark: 'M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z',
  left: 'M15 19l-7-7 7-7',
  right: 'M9 5l7 7-7 7',
  video:
    'M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z',
  close: 'M6 18L18 6M6 6l12 12',
} as const;

export interface FilmstripOptions {
  container: HTMLElement;
  resolveThumbnail: (page: Page) => Promise<Blob | undefined>;
  onSelectPage: (index: number) => void;
  onReorderPage: (fromIndex: number, toIndex: number) => void;
  onToggleBookmark: (index: number) => void;
  onClose: () => void;
}

export class FilmstripDrawer {
  private readonly container: HTMLElement;
  private readonly options: FilmstripOptions;
  private readonly thumbPool = new ObjectUrlPool();
  private readonly listEl: HTMLElement;
  private readonly filterBtn: HTMLButtonElement;
  private readonly countLabel: HTMLElement;

  private bookmarkedOnly = false;
  private isOpen = false;
  private renderToken = 0;
  private dragSourceIndex: number | null = null;
  private album: Album | null = null;
  private activeIndices: number[] = [];

  constructor(options: FilmstripOptions) {
    this.options = options;
    this.container = options.container;

    this.countLabel = el('span', {
      className: 'text-xs font-medium text-slate-300',
      text: '0 page',
    });

    this.filterBtn = el(
      'button',
      {
        className:
          'control-btn px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1.5 transition cursor-pointer',
        ariaPressed: false,
      },
      [createSvgIcon(ICONS.bookmark, 'w-3.5 h-3.5'), el('span', { text: 'Marque-pages' })],
    );
    this.filterBtn.addEventListener('click', () => {
      this.bookmarkedOnly = !this.bookmarkedOnly;
      this.filterBtn.setAttribute('aria-pressed', String(this.bookmarkedOnly));
      this.filterBtn.classList.toggle('bg-amber-500', this.bookmarkedOnly);
      this.filterBtn.classList.toggle('text-slate-950', this.bookmarkedOnly);
      this.filterBtn.classList.toggle('bg-slate-800', !this.bookmarkedOnly);
      this.filterBtn.classList.toggle('text-slate-200', !this.bookmarkedOnly);
      this.render();
    });

    const closeBtn = el(
      'button',
      {
        className: 'control-btn p-1 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer',
        ariaLabel: 'Fermer la bande de vignettes',
      },
      [createSvgIcon(ICONS.close, 'w-4 h-4')],
    );
    closeBtn.addEventListener('click', () => this.options.onClose());

    const header = el(
      'div',
      {
        className: 'flex items-center justify-between gap-2 px-3 py-1.5 border-b border-white/10',
      },
      [
        el('div', { className: 'flex items-center gap-2' }, [
          el('span', { className: 'text-xs font-semibold text-slate-100', text: 'Vignettes' }),
          this.countLabel,
        ]),
        el('div', { className: 'flex items-center gap-1.5' }, [this.filterBtn, closeBtn]),
      ],
    );

    this.listEl = el('div', {
      className: 'flex items-stretch gap-2 overflow-x-auto px-3 py-2',
    });

    this.container.appendChild(header);
    this.container.appendChild(this.listEl);
  }

  setOpen(open: boolean): void {
    this.isOpen = open;
    this.container.classList.toggle('hidden', !open);
    if (open) {
      this.render();
    }
  }

  getIsOpen(): boolean {
    return this.isOpen;
  }

  update(album: Album | null, activeIndices: number[]): void {
    this.album = album;
    this.activeIndices = activeIndices;
    if (this.isOpen) {
      this.render();
    }
  }

  destroy(): void {
    this.thumbPool.revokeAll();
  }

  private render(): void {
    this.renderToken += 1;
    const token = this.renderToken;
    clearChildren(this.listEl);

    if (!this.album || this.album.pages.length === 0) {
      this.countLabel.textContent = '0 page';
      this.listEl.appendChild(
        el('p', {
          className: 'text-xs text-slate-400 py-3',
          text: 'Aucune page dans cet album.',
        }),
      );
      return;
    }

    const pages = this.album.pages;
    const entries = pages
      .map((page, index) => ({ page, index }))
      .filter((entry) => !this.bookmarkedOnly || entry.page.isBookmarked);

    const keepKeys = new Set<string>();
    for (const entry of entries) {
      keepKeys.add(entry.page.asset.thumbnailKey ?? entry.page.asset.blobKey);
    }
    this.thumbPool.syncKeys(keepKeys);

    this.countLabel.textContent = `${entries.length} / ${pages.length} page${pages.length > 1 ? 's' : ''}`;

    if (entries.length === 0) {
      this.listEl.appendChild(
        el('p', {
          className: 'text-xs text-slate-400 py-3',
          text: 'Aucune page marquée comme favorite.',
        }),
      );
      return;
    }

    let lastChapter = '';
    for (const { page, index } of entries) {
      const isActive = this.activeIndices.includes(index);
      const chapter = page.chapter?.trim() ?? '';
      const showChapterBadge = chapter.length > 0 && chapter !== lastChapter;
      lastChapter = chapter;

      const thumbImg = el('img', {
        className: 'w-full h-full object-cover hidden',
        attrs: { alt: page.captionTitle || page.asset.fileName, draggable: 'false' },
      });
      const fallbackText = el('span', {
        className: 'text-xs font-mono text-slate-300',
        text: String(index + 1),
      });

      const thumbBox = el(
        'button',
        {
          className: `control-btn relative w-24 h-16 rounded-lg overflow-hidden bg-slate-800 flex items-center justify-center border-2 transition cursor-pointer shrink-0 ${isActive ? 'border-amber-400 shadow-lg' : 'border-white/10 hover:border-white/30'}`,
          ariaLabel: `Aller à la page ${index + 1} : ${page.captionTitle || page.asset.fileName}`,
          ariaPressed: isActive,
        },
        [
          fallbackText,
          thumbImg,
          el('span', {
            className:
              'absolute bottom-0.5 left-1 bg-slate-950/80 text-slate-100 text-xs px-1 rounded font-mono leading-tight',
            text: String(index + 1),
          }),
          page.asset.kind === 'video'
            ? el('span', { className: 'absolute top-0.5 left-0.5 bg-slate-950/80 p-0.5 rounded' }, [
                createSvgIcon(ICONS.video, 'w-3 h-3 text-amber-300'),
              ])
            : null,
          page.isBookmarked
            ? el('span', { className: 'absolute top-0.5 right-0.5' }, [
                createSvgIcon(ICONS.bookmark, 'w-3.5 h-3.5 text-amber-400', true),
              ])
            : null,
        ],
      );
      thumbBox.addEventListener('click', () => this.options.onSelectPage(index));

      const moveLeftBtn = el(
        'button',
        {
          className:
            'control-btn p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-slate-100 disabled:opacity-30 cursor-pointer',
          ariaLabel: `Déplacer la page ${index + 1} vers la gauche`,
          disabled: index === 0,
        },
        [createSvgIcon(ICONS.left, 'w-3 h-3')],
      );
      moveLeftBtn.addEventListener('click', () => this.options.onReorderPage(index, index - 1));

      const bookmarkMiniBtn = el(
        'button',
        {
          className: `control-btn p-0.5 rounded hover:bg-white/10 cursor-pointer ${page.isBookmarked ? 'text-amber-400' : 'text-slate-400 hover:text-slate-100'}`,
          ariaLabel: page.isBookmarked
            ? `Retirer le marque-page de la page ${index + 1}`
            : `Marquer la page ${index + 1}`,
          ariaPressed: page.isBookmarked,
        },
        [createSvgIcon(ICONS.bookmark, 'w-3 h-3', page.isBookmarked)],
      );
      bookmarkMiniBtn.addEventListener('click', () => this.options.onToggleBookmark(index));

      const moveRightBtn = el(
        'button',
        {
          className:
            'control-btn p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-slate-100 disabled:opacity-30 cursor-pointer',
          ariaLabel: `Déplacer la page ${index + 1} vers la droite`,
          disabled: index === pages.length - 1,
        },
        [createSvgIcon(ICONS.right, 'w-3 h-3')],
      );
      moveRightBtn.addEventListener('click', () => this.options.onReorderPage(index, index + 1));

      const tile = el(
        'div',
        {
          className: 'flex flex-col items-center gap-1 shrink-0',
          attrs: { draggable: 'true', 'data-filmstrip-index': String(index) },
        },
        [
          showChapterBadge
            ? el('span', {
                className: 'text-xs font-medium text-amber-300 max-w-24 truncate leading-none',
                text: chapter,
                title: chapter,
              })
            : el('span', { className: 'h-3', attrs: { 'aria-hidden': 'true' } }),
          thumbBox,
          el('div', { className: 'flex items-center gap-1' }, [
            moveLeftBtn,
            bookmarkMiniBtn,
            moveRightBtn,
          ]),
        ],
      );

      tile.addEventListener('dragstart', () => {
        this.dragSourceIndex = index;
        tile.classList.add('opacity-50');
      });
      tile.addEventListener('dragend', () => {
        this.dragSourceIndex = null;
        tile.classList.remove('opacity-50');
      });
      tile.addEventListener('dragover', (event) => {
        event.preventDefault();
      });
      tile.addEventListener('drop', (event) => {
        event.preventDefault();
        if (this.dragSourceIndex !== null && this.dragSourceIndex !== index) {
          this.options.onReorderPage(this.dragSourceIndex, index);
        }
        this.dragSourceIndex = null;
      });

      this.listEl.appendChild(tile);

      const thumbKey = page.asset.thumbnailKey ?? page.asset.blobKey;
      void this.options.resolveThumbnail(page).then((blob) => {
        if (!blob || token !== this.renderToken) return;
        thumbImg.src = this.thumbPool.getBlobUrl(thumbKey, blob);
        thumbImg.classList.remove('hidden');
        fallbackText.classList.add('hidden');
      });
    }
  }
}
