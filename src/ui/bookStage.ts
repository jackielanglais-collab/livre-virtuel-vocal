import { computeSpread } from '../book/pagination';
import { ObjectUrlPool } from '../media/objectUrlPool';
import {
  DEFAULT_APP_SETTINGS,
  type Album,
  type LayoutMode,
  type Page,
  type PlaybackStatus,
} from '../types';
import { clamp, clearChildren, createSvgIcon, el, formatTime } from './dom';

const ICONS = {
  alert:
    'M12 9v2m0 4h.01M10.29 3.86l-7.5 13A1 1 0 003.65 18h16.7a1 1 0 00.86-1.5l-7.5-13a1 1 0 00-1.72 0z',
  bookmark: 'M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z',
  mic: 'M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z',
  volumeOn: 'M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 010 7.07M19.07 4.93a10 10 0 010 14.14',
  volumeOff: 'M11 5L6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6',
  zoomIn: 'M12 5v14M5 12h14',
  zoomOut: 'M5 12h14',
  edit: 'M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z',
  upload: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12',
  speaker: 'M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 010 7.07',
  prev: 'M15 19l-7-7 7-7',
  next: 'M9 5l7 7-7 7',
  book: 'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253',
} as const;

export interface BookStageOptions {
  container: HTMLElement;
  urlPool: ObjectUrlPool;
  resolveBlob: (page: Page) => Promise<Blob | undefined>;
  onNavigate: (direction: 1 | -1) => void;
  onAutoAdvance: () => void;
  onPlaybackRejected: (message: string) => void;
  onVideoAudioStateChange: (isAudiblePlaying: boolean) => void;
  onDropFiles: (files: File[]) => void;
  onEditPage: (pageIndex: number) => void;
  onToggleBookmark: (pageIndex: number) => void;
  onPlayVoiceNote: (page: Page) => void;
  onReadCaption: (page: Page) => void;
  onRequestLoadMedia: () => void;
  onRequestDemoAlbum: () => void;
}

interface MountedVideoEntry {
  pageIndex: number;
  page: Page;
  video: HTMLVideoElement;
  scrubber: HTMLInputElement;
  timeLabel: HTMLElement;
  muteBtn: HTMLButtonElement;
  volumeSlider: HTMLInputElement;
}

const MIN_PAGE_TURN_DURATION_MS = 0;
const MAX_PAGE_TURN_DURATION_MS = 2500;
const PAGE_TURN_CLEANUP_BUFFER_MS = 80;

interface BoxRect {
  left: number;
  top: number;
  width: number;
  height: number;
  usePx: boolean;
}

export class BookStage {
  private readonly container: HTMLElement;
  private readonly urlPool: ObjectUrlPool;
  private readonly options: BookStageOptions;

  private readonly spreadEl: HTMLElement;
  private readonly dropOverlay: HTMLElement;
  private readonly leftZone: HTMLButtonElement;
  private readonly rightZone: HTMLButtonElement;

  private album: Album | null = null;
  private currentIndex = 0;
  private layoutMode: LayoutMode = 'single';
  private coverIsolated = true;
  private status: PlaybackStatus = 'idle';
  private isMuted = false;
  private volume = 0.9;
  private captionsVisible = true;
  private pageTurnDurationMs = DEFAULT_APP_SETTINGS.pageTurnDurationMs;
  private lastSpreadKey = '';
  private renderToken = 0;

  // Transition 3D "page tournée"
  private turnOverlay: HTMLElement | null = null;
  private turnCleanupTimer: ReturnType<typeof setTimeout> | null = null;
  private lastKeepKeys = new Set<string>();
  private transitionKeepKeys = new Set<string>();
  private hasRenderedSpread = false;
  private lastSpreadBlobKeys: string[] = [];

  private slideTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private mountedVideos: MountedVideoEntry[] = [];
  private activeVideoSlot = 0;
  private lastAudibleState = false;

  // Zoom & pan (photo simple ou zoom actif)
  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private activeZoomImg: HTMLImageElement | null = null;
  private activeZoomRotation = 0;
  private activeZoomLabel: HTMLElement | null = null;

  // Swipe tactile / pan
  private pointerStartX = 0;
  private pointerStartY = 0;
  private pointerId: number | null = null;
  private isPanning = false;
  private dragDepth = 0;

  private readonly handleVisibilityChange: () => void;

  constructor(options: BookStageOptions) {
    this.options = options;
    this.container = options.container;
    this.urlPool = options.urlPool;

    this.spreadEl = el('div', {
      className: 'book-spread w-full h-full flex items-stretch justify-center gap-0 min-h-0',
    });

    this.leftZone = el(
      'button',
      {
        className: 'edge-nav-btn edge-nav-left',
        ariaLabel: 'Page précédente',
        title: 'Page précédente (←)',
      },
      [createSvgIcon(ICONS.prev, 'w-5 h-5')],
    );
    this.leftZone.addEventListener('click', () => this.options.onNavigate(-1));

    this.rightZone = el(
      'button',
      {
        className: 'edge-nav-btn edge-nav-right',
        ariaLabel: 'Page suivante',
        title: 'Page suivante (→)',
      },
      [createSvgIcon(ICONS.next, 'w-5 h-5')],
    );
    this.rightZone.addEventListener('click', () => this.options.onNavigate(1));

    this.dropOverlay = el(
      'div',
      {
        className:
          'hidden absolute inset-3 rounded-2xl border-2 border-dashed border-amber-400/80 bg-slate-950/85 z-40 flex flex-col items-center justify-center gap-3 pointer-events-none',
      },
      [
        createSvgIcon(ICONS.upload, 'w-12 h-12 text-amber-400'),
        el('p', {
          className: 'font-serif text-xl font-semibold text-slate-50',
          text: 'Déposez vos photos, vidéos, PDF ou archive .zip',
        }),
        el('p', {
          className: 'text-sm text-slate-300',
          text: 'Tout reste traité localement sur votre appareil.',
        }),
      ],
    );

    this.container.appendChild(this.spreadEl);
    this.container.appendChild(this.leftZone);
    this.container.appendChild(this.rightZone);
    this.container.appendChild(this.dropOverlay);

    this.attachSwipeListeners();
    this.attachDropListeners();

    this.handleVisibilityChange = () => {
      if (document.hidden) {
        this.cancelSlideTimer();
      } else {
        this.schedulePhotoAdvanceIfNeeded();
      }
    };
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  setCaptionsVisible(visible: boolean): void {
    this.captionsVisible = visible;
    this.lastSpreadKey = '';
    this.syncDisplay();
  }

  setPageTurnDuration(durationMs: number): void {
    const safe = Number.isFinite(durationMs)
      ? Math.round(durationMs)
      : DEFAULT_APP_SETTINGS.pageTurnDurationMs;
    this.pageTurnDurationMs = clamp(safe, MIN_PAGE_TURN_DURATION_MS, MAX_PAGE_TURN_DURATION_MS);
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
    for (const entry of this.mountedVideos) {
      entry.video.muted = muted;
      this.refreshMuteButton(entry.muteBtn, muted);
    }
    this.refreshAudibleVideoState();
  }

  isMutedState(): boolean {
    return this.isMuted;
  }

  resetZoom(): boolean {
    if (this.zoom === 1 && this.panX === 0 && this.panY === 0) {
      return false;
    }
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.applyZoomTransform();
    return true;
  }

  getZoom(): number {
    return this.zoom;
  }

  update(params: {
    album: Album | null;
    currentIndex: number;
    layoutMode: LayoutMode;
    coverIsolated: boolean;
    status: PlaybackStatus;
    turnDirection?: 1 | -1 | null;
  }): void {
    const prevIndex = this.currentIndex;
    this.album = params.album;
    this.currentIndex = params.currentIndex;
    this.layoutMode = params.layoutMode;
    this.coverIsolated = params.coverIsolated;
    this.status = params.status;

    const dir =
      params.turnDirection !== undefined
        ? params.turnDirection
        : params.currentIndex > prevIndex
          ? 1
          : params.currentIndex < prevIndex
            ? -1
            : null;

    this.syncDisplay(dir);
  }

  destroy(): void {
    this.clearTurnOverlay(false);
    this.cancelSlideTimer();
    this.teardownVideos();
    this.urlPool.revokeAll();
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private prefersReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  private clearTurnOverlay(syncPool = true): void {
    if (this.turnCleanupTimer !== null) {
      clearTimeout(this.turnCleanupTimer);
      this.turnCleanupTimer = null;
    }
    if (this.turnOverlay) {
      this.turnOverlay.remove();
      this.turnOverlay = null;
    }
    this.transitionKeepKeys.clear();
    if (syncPool && this.lastKeepKeys.size > 0) {
      this.urlPool.syncKeys(this.lastKeepKeys);
    }
  }

  private syncDisplay(turnDirection: 1 | -1 | null = null): void {
    this.cancelSlideTimer();

    if (!this.album || this.album.pages.length === 0) {
      this.lastSpreadKey = '';
      this.clearTurnOverlay(false);
      this.hasRenderedSpread = false;
      this.lastSpreadBlobKeys = [];
      this.lastKeepKeys.clear();
      this.teardownVideos();
      this.urlPool.revokeAll();
      this.leftZone.classList.add('hidden');
      this.rightZone.classList.add('hidden');
      this.renderWelcome();
      return;
    }

    const spread = computeSpread(
      this.album.pages.length,
      this.currentIndex,
      this.layoutMode,
      this.coverIsolated,
    );

    const hasPrev = (spread.indices[0] ?? 0) > 0;
    const hasNext = (spread.indices[spread.indices.length - 1] ?? 0) < this.album.pages.length - 1;
    this.leftZone.classList.toggle('hidden', !hasPrev);
    this.rightZone.classList.toggle('hidden', !hasNext);

    const spreadKey = [
      this.album.id,
      this.layoutMode,
      this.coverIsolated ? 'c1' : 'c0',
      this.captionsVisible ? 'cap1' : 'cap0',
      ...spread.indices.map((idx) => {
        const p = this.album?.pages[idx];
        return p
          ? `${p.id}:${p.rotationDeg}:${p.captionTitle ?? ''}:${p.caption ?? ''}:${p.dateTaken ?? ''}:${p.location ?? ''}:${p.chapter ?? ''}:${p.isBookmarked ? '1' : '0'}:${p.voiceNoteKey ?? ''}`
          : String(idx);
      }),
    ].join('|');

    if (spreadKey !== this.lastSpreadKey) {
      this.lastSpreadKey = spreadKey;
      this.zoom = 1;
      this.panX = 0;
      this.panY = 0;
      this.activeZoomImg = null;
      this.activeZoomLabel = null;
      this.renderSpread(spread.indices, spread.isCover, turnDirection);
    } else {
      this.applyPlaybackStatus();
    }
  }

  private renderWelcome(): void {
    this.clearTurnOverlay(false);
    this.hasRenderedSpread = false;
    this.lastSpreadBlobKeys = [];
    clearChildren(this.spreadEl);
    this.spreadEl.className = 'book-spread w-full h-full flex items-center justify-center min-h-0';

    const loadAction = el(
      'button',
      {
        className:
          'control-btn bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-semibold px-4 py-2.5 rounded-xl flex items-center gap-2 transition shadow-md text-sm cursor-pointer',
      },
      [createSvgIcon(ICONS.upload, 'w-4 h-4 shrink-0'), el('span', { text: 'Charger des médias' })],
    );
    loadAction.addEventListener('click', () => this.options.onRequestLoadMedia());

    const demoAction = el(
      'button',
      {
        className:
          'control-btn bg-slate-800 hover:bg-slate-700 active:scale-95 text-amber-200 border border-amber-300/35 font-medium px-4 py-2.5 rounded-xl flex items-center gap-2 transition shadow-md text-sm cursor-pointer',
      },
      [
        createSvgIcon(ICONS.book, 'w-4 h-4 shrink-0 text-amber-300'),
        el('span', { text: 'Ouvrir l’album démo (5 pages)' }),
      ],
    );
    demoAction.addEventListener('click', () => this.options.onRequestDemoAlbum());

    const card = el(
      'div',
      {
        className: 'text-center px-6 py-8 flex flex-col items-center gap-4 max-w-xl',
      },
      [
        el(
          'div',
          {
            className:
              'w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-800/80 border border-white/10 flex items-center justify-center shadow-lg',
          },
          [createSvgIcon(ICONS.book, 'w-9 h-9 sm:w-11 sm:h-11 text-amber-400')],
        ),
        el('h2', {
          className: 'font-serif text-xl sm:text-3xl font-semibold stage-title',
          text: 'Votre album photo & vidéo interactif',
        }),
        el('p', {
          className: 'text-sm sm:text-base stage-muted leading-relaxed',
          text: 'Glissez-déposez des photos, vidéos, PDF ou une archive .zip ici, ou utilisez les boutons ci-dessous. Tout reste strictement local et hors-ligne.',
        }),
        el('div', { className: 'flex flex-wrap items-center justify-center gap-3 pt-1' }, [
          loadAction,
          demoAction,
        ]),
        el('p', {
          className: 'text-xs stage-muted',
          text: 'Raccourcis : ← / → tourner, Espace lecture/pause, F plein écran, B marque-page, M muet, V maintien Push-to-Talk.',
        }),
      ],
    );

    this.spreadEl.appendChild(card);
  }

  private renderSpread(indices: number[], isCover: boolean, turnDirection: 1 | -1 | null): void {
    const album = this.album;
    if (!album) return;

    const shouldAnimateTurn =
      turnDirection !== null &&
      this.hasRenderedSpread &&
      this.pageTurnDurationMs > 0 &&
      !this.prefersReducedMotion();

    // Capturer la spread sortante avant tout démontage
    let oldSnapshots: HTMLElement[] = [];
    let oldRects: BoxRect[] = [];
    this.clearTurnOverlay(false);

    if (shouldAnimateTurn) {
      const oldArticles = Array.from(this.spreadEl.children).filter(
        (node): node is HTMLElement => node instanceof HTMLElement && node.tagName === 'ARTICLE',
      );
      oldSnapshots = oldArticles.map((article) => this.createPageSnapshot(article));
      oldRects = oldArticles.map((article) => this.measureRelativeRect(article));
      this.transitionKeepKeys = new Set(this.lastSpreadBlobKeys);
    }

    this.renderToken += 1;
    const token = this.renderToken;

    this.teardownVideos();
    this.activeVideoSlot = 0;

    // Fenêtre glissante d'ObjectURL : [-1, +2] autour de la spread active (+ clés en transition)
    const firstIdx = indices[0] ?? 0;
    const lastIdx = indices[indices.length - 1] ?? firstIdx;
    const keepKeys = new Set<string>();
    for (
      let i = Math.max(0, firstIdx - 1);
      i <= Math.min(album.pages.length - 1, lastIdx + 2);
      i += 1
    ) {
      const p = album.pages[i];
      if (p) keepKeys.add(p.asset.blobKey);
    }
    this.lastKeepKeys = keepKeys;
    this.urlPool.syncKeys(new Set([...keepKeys, ...this.transitionKeepKeys]));

    clearChildren(this.spreadEl);

    const isDouble = indices.length === 2;
    this.spreadEl.className = isDouble
      ? 'book-spread w-full h-full grid grid-cols-2 items-stretch min-h-0 px-8 sm:px-12 py-2 sm:py-3'
      : 'book-spread w-full h-full flex items-stretch justify-center min-h-0 px-8 sm:px-12 py-2 sm:py-3';

    const spineEl = isDouble
      ? el('div', { className: 'book-spine pointer-events-none', attrs: { 'aria-hidden': 'true' } })
      : null;

    const newArticles: HTMLElement[] = [];
    const mediaListeners = new Map<number, (imgSrc: string, rotationDeg: number) => void>();

    indices.forEach((pageIndex, slotIndex) => {
      const page = album.pages[pageIndex];
      if (!page) return;

      const pageFrame = this.buildPageFrame(
        page,
        pageIndex,
        isDouble,
        slotIndex,
        isCover,
        token,
        (imgSrc, rotationDeg) => {
          mediaListeners.get(slotIndex)?.(imgSrc, rotationDeg);
        },
      );
      newArticles.push(pageFrame);
      this.spreadEl.appendChild(pageFrame);

      if (isDouble && slotIndex === 0 && spineEl) {
        this.spreadEl.appendChild(spineEl);
      }
    });

    this.hasRenderedSpread = true;
    this.lastSpreadBlobKeys = indices
      .map((i) => album.pages[i]?.asset.blobKey)
      .filter((k): k is string => Boolean(k));

    if (
      shouldAnimateTurn &&
      turnDirection !== null &&
      oldSnapshots.length > 0 &&
      newArticles.length > 0
    ) {
      const newRects = newArticles.map((article) => this.measureRelativeRect(article));
      this.mountPageTurnOverlay(
        turnDirection,
        oldSnapshots,
        oldRects,
        newArticles,
        newRects,
        mediaListeners,
      );
    }

    // Préchargement asynchrone discret des voisins
    for (const neighborIdx of [firstIdx - 1, lastIdx + 1, lastIdx + 2]) {
      const np = album.pages[neighborIdx];
      if (!np || this.urlPool.has(np.asset.blobKey)) continue;
      void this.options.resolveBlob(np).then((blob) => {
        if (blob && token === this.renderToken) {
          this.urlPool.getBlobUrl(np.asset.blobKey, blob);
        }
      });
    }
  }

  private measureRelativeRect(element: HTMLElement): BoxRect {
    const stageRect = this.container.getBoundingClientRect();
    const elRect = element.getBoundingClientRect();
    if (stageRect.width > 0 && elRect.width > 0) {
      return {
        left: elRect.left - stageRect.left,
        top: elRect.top - stageRect.top,
        width: elRect.width,
        height: elRect.height,
        usePx: true,
      };
    }
    return { left: 0, top: 0, width: 0, height: 0, usePx: false };
  }

  private applyBoxRect(
    node: HTMLElement,
    rect: BoxRect,
    fallback: 'single' | 'left' | 'right',
  ): void {
    if (rect.usePx) {
      node.style.left = `${rect.left}px`;
      node.style.top = `${rect.top}px`;
      node.style.width = `${rect.width}px`;
      node.style.height = `${rect.height}px`;
      return;
    }
    node.style.top = '0.5rem';
    node.style.bottom = '0.5rem';
    if (fallback === 'left') {
      node.style.left = '2rem';
      node.style.width = 'calc(50% - 2rem)';
    } else if (fallback === 'right') {
      node.style.left = '50%';
      node.style.width = 'calc(50% - 2rem)';
    } else {
      node.style.left = '2rem';
      node.style.right = '2rem';
    }
  }

  private createPageSnapshot(articleEl: HTMLElement): HTMLElement {
    const snapshot = el('div', {
      className: `${articleEl.className} page-turn-snapshot`,
      attrs: { 'aria-hidden': 'true' },
    });

    const liveVideos = Array.from(articleEl.querySelectorAll('video'));
    let videoIndex = 0;

    for (const child of Array.from(articleEl.childNodes)) {
      const cloned = child.cloneNode(true);
      if (cloned instanceof HTMLElement) {
        // Nettoyer les IDs dupliqués et empêcher le focus clavier
        if (cloned.id) cloned.removeAttribute('id');
        cloned.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
        cloned.querySelectorAll('button, input, a, select, textarea').forEach((node) => {
          node.setAttribute('tabindex', '-1');
        });
        cloned.querySelectorAll('.video-controls-bar').forEach((bar) => bar.remove());

        const clonedVideos = Array.from(cloned.querySelectorAll('video'));
        for (const clonedVideo of clonedVideos) {
          const liveVideo = liveVideos[videoIndex];
          videoIndex += 1;
          let replacement: HTMLElement;
          if (liveVideo && liveVideo.readyState >= 2 && liveVideo.videoWidth > 0) {
            const canvas = el('canvas', {
              className: 'w-full h-full object-contain',
            }) as HTMLCanvasElement;
            canvas.width = liveVideo.videoWidth;
            canvas.height = liveVideo.videoHeight;
            canvas.style.transform = liveVideo.style.transform;
            try {
              const ctx = canvas.getContext('2d');
              ctx?.drawImage(liveVideo, 0, 0, canvas.width, canvas.height);
              replacement = canvas;
            } catch {
              replacement = el('div', {
                className: 'w-full h-full bg-slate-950/90 flex items-center justify-center',
              });
            }
          } else {
            replacement = el('div', {
              className: 'w-full h-full bg-slate-950/90 flex items-center justify-center',
            });
          }
          clonedVideo.replaceWith(replacement);
        }
      }
      snapshot.appendChild(cloned);
    }

    return snapshot;
  }

  private syncSnapshotImage(snapshot: HTMLElement, imgSrc: string, rotationDeg: number): void {
    const existingImg = snapshot.querySelector('img');
    if (existingImg) {
      existingImg.src = imgSrc;
      existingImg.style.transform = `rotate(${rotationDeg}deg)`;
      return;
    }
    const mediaBox = snapshot.firstElementChild;
    if (mediaBox instanceof HTMLElement) {
      const loadingLabel = mediaBox.querySelector('span');
      loadingLabel?.remove();
      const img = el('img', {
        className: 'max-w-full max-h-full w-full h-full object-contain select-none',
        attrs: { src: imgSrc, alt: '', draggable: 'false' },
      });
      img.style.transform = `rotate(${rotationDeg}deg)`;
      mediaBox.appendChild(img);
    }
  }

  private mountPageTurnOverlay(
    turnDirection: 1 | -1,
    oldSnapshots: HTMLElement[],
    oldRects: BoxRect[],
    newArticles: HTMLElement[],
    newRects: BoxRect[],
    mediaListeners: Map<number, (imgSrc: string, rotationDeg: number) => void>,
  ): void {
    const overlay = el('div', {
      className: 'page-turn-overlay',
      attrs: { 'aria-hidden': 'true' },
    });
    overlay.style.setProperty('--page-turn-duration', `${this.pageTurnDurationMs}ms`);

    const isDoubleToDouble = oldSnapshots.length === 2 && newArticles.length === 2;
    let leaf: HTMLElement;

    if (isDoubleToDouble && turnDirection === 1) {
      const leftUnderlay = el('div', { className: 'page-turn-underlay' }, [
        oldSnapshots[0],
        el('div', { className: 'page-turn-shadow page-turn-shadow-landing-left inset-0' }),
      ]);
      this.applyBoxRect(leftUnderlay, newRects[0] ?? oldRects[0]!, 'left');
      overlay.appendChild(leftUnderlay);

      const revealShadow = el('div', {
        className: 'page-turn-shadow page-turn-shadow-reveal-right',
      });
      this.applyBoxRect(revealShadow, newRects[1] ?? oldRects[1]!, 'right');
      overlay.appendChild(revealShadow);

      const backSnapshot = this.createPageSnapshot(newArticles[0]!);
      mediaListeners.set(0, (src, rot) => this.syncSnapshotImage(backSnapshot, src, rot));

      const frontFace = el('div', { className: 'page-turn-face page-turn-face-front' }, [
        oldSnapshots[1],
        el('div', { className: 'page-turn-sheen page-turn-sheen-front-next' }),
      ]);
      const backFace = el('div', { className: 'page-turn-face page-turn-face-back' }, [
        backSnapshot,
        el('div', { className: 'page-turn-sheen page-turn-sheen-back-next' }),
      ]);
      leaf = el('div', { className: 'page-turn-leaf page-turn-leaf-next' }, [frontFace, backFace]);
      this.applyBoxRect(leaf, oldRects[1]!, 'right');
      overlay.appendChild(leaf);
    } else if (isDoubleToDouble && turnDirection === -1) {
      const rightUnderlay = el('div', { className: 'page-turn-underlay' }, [
        oldSnapshots[1],
        el('div', { className: 'page-turn-shadow page-turn-shadow-landing-right inset-0' }),
      ]);
      this.applyBoxRect(rightUnderlay, newRects[1] ?? oldRects[1]!, 'right');
      overlay.appendChild(rightUnderlay);

      const revealShadow = el('div', {
        className: 'page-turn-shadow page-turn-shadow-reveal-left',
      });
      this.applyBoxRect(revealShadow, newRects[0] ?? oldRects[0]!, 'left');
      overlay.appendChild(revealShadow);

      const backSnapshot = this.createPageSnapshot(newArticles[1]!);
      mediaListeners.set(1, (src, rot) => this.syncSnapshotImage(backSnapshot, src, rot));

      const frontFace = el('div', { className: 'page-turn-face page-turn-face-front' }, [
        oldSnapshots[0],
        el('div', { className: 'page-turn-sheen page-turn-sheen-front-prev' }),
      ]);
      const backFace = el('div', { className: 'page-turn-face page-turn-face-back' }, [
        backSnapshot,
        el('div', { className: 'page-turn-sheen page-turn-sheen-back-prev' }),
      ]);
      leaf = el('div', { className: 'page-turn-leaf page-turn-leaf-prev' }, [frontFace, backFace]);
      this.applyBoxRect(leaf, oldRects[0]!, 'left');
      overlay.appendChild(leaf);
    } else if (turnDirection === 1) {
      const outgoingSlot = oldSnapshots.length - 1;
      const revealShadow = el('div', {
        className: 'page-turn-shadow page-turn-shadow-reveal-single',
      });
      this.applyBoxRect(
        revealShadow,
        newRects[newRects.length - 1] ?? oldRects[outgoingSlot]!,
        newArticles.length === 2 ? 'right' : 'single',
      );
      overlay.appendChild(revealShadow);

      const frontFace = el('div', { className: 'page-turn-face page-turn-face-front' }, [
        oldSnapshots[outgoingSlot],
        el('div', { className: 'page-turn-sheen page-turn-sheen-front-next' }),
      ]);
      const backFace = el('div', { className: 'page-turn-face page-turn-face-back' }, [
        el('div', { className: 'page-turn-paper-back' }),
        el('div', { className: 'page-turn-sheen page-turn-sheen-back-next' }),
      ]);
      leaf = el('div', { className: 'page-turn-leaf page-turn-leaf-single-next' }, [
        frontFace,
        backFace,
      ]);
      this.applyBoxRect(
        leaf,
        oldRects[outgoingSlot]!,
        oldSnapshots.length === 2 ? 'right' : 'single',
      );
      overlay.appendChild(leaf);
    } else {
      // Retour arrière (simple page ou bascule 1↔2) : la page précédente se rabat depuis la gauche
      oldSnapshots.forEach((snap, idx) => {
        const underlay = el('div', { className: 'page-turn-underlay' }, [
          snap,
          idx === oldSnapshots.length - 1
            ? el('div', { className: 'page-turn-shadow page-turn-shadow-landing-single inset-0' })
            : null,
        ]);
        const fallback = oldSnapshots.length === 2 ? (idx === 0 ? 'left' : 'right') : 'single';
        this.applyBoxRect(underlay, oldRects[idx]!, fallback);
        overlay.appendChild(underlay);
      });

      const incomingSlot = newArticles.length - 1;
      const incomingSnapshot = this.createPageSnapshot(newArticles[incomingSlot]!);
      mediaListeners.set(incomingSlot, (src, rot) =>
        this.syncSnapshotImage(incomingSnapshot, src, rot),
      );

      const frontFace = el('div', { className: 'page-turn-face page-turn-face-front' }, [
        incomingSnapshot,
        el('div', { className: 'page-turn-sheen page-turn-sheen-front-prev' }),
      ]);
      const backFace = el('div', { className: 'page-turn-face page-turn-face-back' }, [
        el('div', { className: 'page-turn-paper-back' }),
        el('div', { className: 'page-turn-sheen page-turn-sheen-back-prev' }),
      ]);
      leaf = el('div', { className: 'page-turn-leaf page-turn-leaf-single-prev' }, [
        frontFace,
        backFace,
      ]);
      this.applyBoxRect(
        leaf,
        newRects[incomingSlot]!,
        newArticles.length === 2 ? 'right' : 'single',
      );
      overlay.appendChild(leaf);
    }

    leaf.addEventListener('animationend', (event) => {
      if (event.target === leaf && this.turnOverlay === overlay) {
        this.clearTurnOverlay(true);
      }
    });

    this.turnOverlay = overlay;
    this.container.appendChild(overlay);
    this.turnCleanupTimer = setTimeout(() => {
      if (this.turnOverlay === overlay) {
        this.clearTurnOverlay(true);
      }
    }, this.pageTurnDurationMs + PAGE_TURN_CLEANUP_BUFFER_MS);
  }

  private buildPageFrame(
    page: Page,
    pageIndex: number,
    isDouble: boolean,
    slotIndex: number,
    isCover: boolean,
    token: number,
    onImageMounted?: (imgSrc: string, rotationDeg: number) => void,
  ): HTMLElement {
    const surfaceClasses = isDouble
      ? `book-page relative flex flex-col min-w-0 min-h-0 overflow-hidden ${slotIndex === 0 ? 'rounded-l-xl book-page-left' : 'rounded-r-xl book-page-right'}`
      : `book-page relative flex flex-col w-full max-w-6xl min-w-0 min-h-0 overflow-hidden rounded-xl ${isCover ? 'book-cover' : ''}`;

    const mediaArea = el('div', {
      className: 'relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden',
    });

    const loadingLabel = el('span', {
      className: 'text-xs stage-muted',
      text: 'Chargement du média…',
    });
    mediaArea.appendChild(loadingLabel);

    const errorPanel = this.createPageErrorPanel(page.asset.fileName);
    mediaArea.appendChild(errorPanel);

    const captionBar = this.captionsVisible ? this.buildCaptionBar(page, pageIndex) : null;

    const frame = el(
      'article',
      {
        className: surfaceClasses,
        attrs: { 'data-page-index': String(pageIndex), 'data-page-id': page.id },
      },
      [mediaArea, captionBar],
    );

    const cachedUrl = this.urlPool.peekUrl(page.asset.blobKey);
    if (cachedUrl) {
      loadingLabel.remove();
      this.mountPageMedia(
        page,
        pageIndex,
        isDouble,
        cachedUrl,
        mediaArea,
        errorPanel,
        onImageMounted,
      );
      return frame;
    }

    void this.options.resolveBlob(page).then((blob) => {
      if (token !== this.renderToken) return;
      loadingLabel.remove();
      if (!blob) {
        this.showPageError(
          errorPanel,
          `Média « ${page.asset.fileName} » introuvable dans le stockage local.`,
        );
        return;
      }

      const url = this.urlPool.getBlobUrl(page.asset.blobKey, blob);
      this.mountPageMedia(page, pageIndex, isDouble, url, mediaArea, errorPanel, onImageMounted);
    });

    return frame;
  }

  private mountPageMedia(
    page: Page,
    pageIndex: number,
    isDouble: boolean,
    url: string,
    mediaArea: HTMLElement,
    errorPanel: HTMLElement,
    onImageMounted?: (imgSrc: string, rotationDeg: number) => void,
  ): void {
    if (page.asset.kind === 'image') {
      const img = el('img', {
        className:
          'max-w-full max-h-full w-full h-full object-contain select-none transition-transform duration-150',
        attrs: { src: url, alt: page.captionTitle || page.asset.fileName, draggable: 'false' },
      });
      img.style.transform = `rotate(${page.rotationDeg}deg)`;
      img.addEventListener('error', () => {
        img.classList.add('hidden');
        this.showPageError(
          errorPanel,
          `Le fichier image « ${page.asset.fileName} » est illisible ou corrompu.`,
        );
      });

      if (!isDouble) {
        this.attachZoomControls(mediaArea, img, page.rotationDeg);
      } else {
        img.addEventListener('dblclick', () => {
          this.options.onEditPage(pageIndex);
        });
      }

      mediaArea.appendChild(img);
      onImageMounted?.(url, page.rotationDeg);
      this.schedulePhotoAdvanceIfNeeded();
    } else {
      const videoEntry = this.createVideoElement(page, pageIndex, url, errorPanel);
      this.mountedVideos.push(videoEntry);
      mediaArea.appendChild(videoEntry.container);
      this.applyPlaybackStatus();
    }
  }

  private createVideoElement(
    page: Page,
    pageIndex: number,
    url: string,
    errorPanel: HTMLElement,
  ): MountedVideoEntry & { container: HTMLElement } {
    const video = el('video', {
      className: 'w-full h-full object-contain',
      attrs: { src: url, playsinline: '' },
    });
    video.muted = this.isMuted;
    video.volume = this.volume;
    video.style.transform = `rotate(${page.rotationDeg}deg)`;

    const scrubber = el('input', {
      className: 'flex-1 accent-amber-400 h-1.5 cursor-pointer min-w-[60px]',
      ariaLabel: 'Position de lecture vidéo',
      attrs: { type: 'range', min: '0', max: '100', step: '0.1', value: '0' },
    }) as HTMLInputElement;

    const timeLabel = el('span', {
      className: 'font-mono text-xs tabular-nums text-slate-200 shrink-0',
      text: '0:00 / 0:00',
    });

    const muteBtn = el(
      'button',
      {
        className: 'control-btn p-1.5 rounded-lg hover:bg-white/10 text-slate-100 cursor-pointer',
        ariaLabel: this.isMuted ? 'Rétablir le son' : 'Couper le son',
        ariaPressed: this.isMuted,
      },
      [createSvgIcon(this.isMuted ? ICONS.volumeOff : ICONS.volumeOn, 'w-4 h-4')],
    );

    const volumeSlider = el('input', {
      className: 'w-16 accent-amber-400 h-1.5 cursor-pointer hidden sm:block',
      ariaLabel: 'Volume vidéo',
      attrs: { type: 'range', min: '0', max: '1', step: '0.05', value: String(this.volume) },
    }) as HTMLInputElement;

    const entry: MountedVideoEntry = {
      pageIndex,
      page,
      video,
      scrubber,
      timeLabel,
      muteBtn,
      volumeSlider,
    };

    muteBtn.addEventListener('click', () => {
      this.setMuted(!this.isMuted);
    });

    volumeSlider.addEventListener('input', () => {
      this.volume = clamp(Number.parseFloat(volumeSlider.value), 0, 1);
      video.volume = this.volume;
      if (this.volume > 0 && this.isMuted) {
        this.setMuted(false);
      }
    });

    scrubber.addEventListener('input', () => {
      const dur = video.duration;
      if (Number.isFinite(dur) && dur > 0) {
        const pct = clamp(Number.parseFloat(scrubber.value), 0, 100);
        video.currentTime = (pct / 100) * dur;
      }
    });

    video.addEventListener('loadedmetadata', () => {
      timeLabel.textContent = `${formatTime(video.currentTime)} / ${formatTime(video.duration)}`;
    });

    video.addEventListener('timeupdate', () => {
      const dur = video.duration;
      if (Number.isFinite(dur) && dur > 0) {
        scrubber.value = String((video.currentTime / dur) * 100);
        timeLabel.textContent = `${formatTime(video.currentTime)} / ${formatTime(dur)}`;
      }
    });

    video.addEventListener('error', () => {
      if (!video.getAttribute('src')) return;
      video.classList.add('hidden');
      this.showPageError(
        errorPanel,
        `Le fichier vidéo « ${page.asset.fileName} » est illisible ou utilise un codec non supporté.`,
      );
      this.refreshAudibleVideoState();
    });

    video.addEventListener('ended', () => {
      const idxInSpread = this.mountedVideos.indexOf(entry);
      if (this.status !== 'playing') {
        this.refreshAudibleVideoState();
        return;
      }
      if (idxInSpread >= 0 && idxInSpread < this.mountedVideos.length - 1) {
        this.activeVideoSlot = idxInSpread + 1;
        this.playVideoEntry(this.mountedVideos[this.activeVideoSlot]);
      } else {
        this.refreshAudibleVideoState();
        this.options.onAutoAdvance();
      }
    });

    video.addEventListener('volumechange', () => {
      this.refreshAudibleVideoState();
    });

    const controlsBar = el(
      'div',
      {
        className:
          'video-controls-bar absolute bottom-2 left-2 right-2 glass-panel rounded-xl px-3 py-1.5 flex items-center gap-2 z-20',
      },
      [scrubber, timeLabel, muteBtn, volumeSlider],
    );

    const container = el(
      'div',
      { className: 'relative w-full h-full flex items-center justify-center' },
      [video, controlsBar],
    );

    return { ...entry, container };
  }

  private attachZoomControls(
    mediaArea: HTMLElement,
    img: HTMLImageElement,
    rotationDeg: number,
  ): void {
    this.activeZoomImg = img;
    this.activeZoomRotation = rotationDeg;

    const zoomOutBtn = el(
      'button',
      {
        className: 'control-btn p-1 rounded-lg hover:bg-white/10 text-slate-100 cursor-pointer',
        ariaLabel: 'Réduire le zoom',
      },
      [createSvgIcon(ICONS.zoomOut, 'w-3.5 h-3.5')],
    );
    const zoomLabel = el('button', {
      className:
        'control-btn px-1.5 py-0.5 rounded-lg hover:bg-white/10 text-xs font-mono tabular-nums text-slate-100 cursor-pointer',
      text: '100%',
      ariaLabel: 'Réinitialiser le zoom à 100 %',
    });
    const zoomInBtn = el(
      'button',
      {
        className: 'control-btn p-1 rounded-lg hover:bg-white/10 text-slate-100 cursor-pointer',
        ariaLabel: 'Agrandir le zoom',
      },
      [createSvgIcon(ICONS.zoomIn, 'w-3.5 h-3.5')],
    );

    this.activeZoomLabel = zoomLabel;

    const updateZoom = (next: number) => {
      this.zoom = clamp(Math.round(next * 100) / 100, 1, 3);
      if (this.zoom === 1) {
        this.panX = 0;
        this.panY = 0;
      }
      this.applyZoomTransform();
    };

    zoomOutBtn.addEventListener('click', () => updateZoom(this.zoom - 0.5));
    zoomLabel.addEventListener('click', () => updateZoom(1));
    zoomInBtn.addEventListener('click', () => updateZoom(this.zoom + 0.5));

    img.addEventListener('dblclick', () => {
      updateZoom(this.zoom > 1 ? 1 : 2);
    });

    mediaArea.addEventListener(
      'wheel',
      (event) => {
        if (!this.activeZoomImg) return;
        event.preventDefault();
        const delta = event.deltaY < 0 ? 0.25 : -0.25;
        updateZoom(this.zoom + delta);
      },
      { passive: false },
    );

    const toolbar = el(
      'div',
      {
        className:
          'zoom-toolbar absolute top-2 right-2 glass-panel rounded-xl px-1.5 py-1 flex items-center gap-0.5 opacity-80 hover:opacity-100 transition-opacity z-20',
      },
      [zoomOutBtn, zoomLabel, zoomInBtn],
    );
    mediaArea.appendChild(toolbar);
  }

  private applyZoomTransform(): void {
    if (this.activeZoomImg) {
      this.activeZoomImg.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom}) rotate(${this.activeZoomRotation}deg)`;
      this.activeZoomImg.style.cursor = this.zoom > 1 ? 'grab' : 'default';
    }
    if (this.activeZoomLabel) {
      this.activeZoomLabel.textContent = `${Math.round(this.zoom * 100)}%`;
    }
  }

  private buildCaptionBar(page: Page, pageIndex: number): HTMLElement {
    const metaParts = [page.chapter, page.dateTaken, page.location].filter((part): part is string =>
      Boolean(part && part.trim().length > 0),
    );

    const bookmarkBtn = el(
      'button',
      {
        className: `control-btn p-1.5 rounded-lg transition cursor-pointer ${page.isBookmarked ? 'text-amber-400 bg-amber-400/15' : 'text-slate-400 hover:text-slate-100 hover:bg-white/10'}`,
        ariaLabel: page.isBookmarked ? 'Retirer le marque-page' : 'Ajouter un marque-page',
        ariaPressed: page.isBookmarked,
        title: 'Marque-page (B)',
      },
      [createSvgIcon(ICONS.bookmark, 'w-3.5 h-3.5', page.isBookmarked)],
    );
    bookmarkBtn.addEventListener('click', () => this.options.onToggleBookmark(pageIndex));

    const editBtn = el(
      'button',
      {
        className:
          'control-btn p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/10 transition cursor-pointer',
        ariaLabel: `Éditer la page ${pageIndex + 1}`,
        title: 'Éditer la légende, le chapitre ou la rotation',
      },
      [createSvgIcon(ICONS.edit, 'w-3.5 h-3.5')],
    );
    editBtn.addEventListener('click', () => this.options.onEditPage(pageIndex));

    const ttsBtn =
      page.captionTitle || page.caption
        ? el(
            'button',
            {
              className:
                'control-btn p-1.5 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-white/10 transition cursor-pointer',
              ariaLabel: 'Lire la légende à voix haute',
              title: 'Narration vocale (TTS)',
            },
            [createSvgIcon(ICONS.speaker, 'w-3.5 h-3.5')],
          )
        : null;
    ttsBtn?.addEventListener('click', () => this.options.onReadCaption(page));

    const noteBtn = page.voiceNoteKey
      ? el(
          'button',
          {
            className:
              'control-btn px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 text-xs font-medium flex items-center gap-1 transition cursor-pointer',
            ariaLabel: 'Écouter la note vocale',
            title: 'Écouter la note vocale de cette page',
          },
          [createSvgIcon(ICONS.mic, 'w-3 h-3'), el('span', { text: 'Note' })],
        )
      : null;
    noteBtn?.addEventListener('click', () => this.options.onPlayVoiceNote(page));

    return el(
      'figcaption',
      {
        className:
          'page-caption shrink-0 px-3 sm:px-4 py-2 border-t border-white/10 flex items-center justify-between gap-2 text-xs',
      },
      [
        el('div', { className: 'min-w-0 flex-1 space-y-0.5' }, [
          el('div', { className: 'flex items-baseline gap-2 min-w-0' }, [
            el('span', {
              className: 'font-serif text-sm font-semibold page-caption-title truncate',
              text: page.captionTitle || page.asset.fileName,
            }),
            metaParts.length > 0
              ? el('span', {
                  className: 'text-xs page-caption-meta truncate hidden md:inline',
                  text: metaParts.join(' · '),
                })
              : null,
          ]),
          page.caption
            ? el('p', {
                className: 'text-xs page-caption-body truncate',
                text: page.caption,
              })
            : null,
        ]),
        el('div', { className: 'flex items-center gap-1 shrink-0' }, [
          noteBtn,
          ttsBtn,
          bookmarkBtn,
          editBtn,
        ]),
      ],
    );
  }

  private createPageErrorPanel(fileName: string): HTMLElement {
    const text = el('p', {
      className: 'text-xs sm:text-sm text-slate-300 leading-relaxed',
      text: `Le média « ${fileName} » est illisible.`,
    });
    const panel = el(
      'div',
      {
        className:
          'hidden absolute inset-4 m-auto max-w-sm h-fit glass-panel rounded-2xl p-4 text-center border border-rose-400/30 shadow-xl z-30',
        attrs: { role: 'alert' },
      },
      [
        el(
          'div',
          {
            className:
              'mx-auto mb-2 w-10 h-10 rounded-full bg-rose-500/15 flex items-center justify-center',
          },
          [createSvgIcon(ICONS.alert, 'w-5 h-5 text-rose-400')],
        ),
        el('p', {
          className: 'text-sm font-semibold text-slate-50 mb-1',
          text: 'Média indisponible',
        }),
        text,
      ],
    );
    return panel;
  }

  private showPageError(panel: HTMLElement, message: string): void {
    const body = panel.querySelector('p:last-child');
    if (body) body.textContent = message;
    panel.classList.remove('hidden');
  }

  private applyPlaybackStatus(): void {
    this.cancelSlideTimer();

    if (this.mountedVideos.length > 0) {
      if (this.status === 'playing') {
        const entry = this.mountedVideos[this.activeVideoSlot] ?? this.mountedVideos[0];
        this.playVideoEntry(entry);
      } else if (this.status === 'stopped') {
        for (const entry of this.mountedVideos) {
          entry.video.pause();
          entry.video.currentTime = 0;
        }
        this.activeVideoSlot = 0;
        this.refreshAudibleVideoState();
      } else {
        for (const entry of this.mountedVideos) {
          entry.video.pause();
        }
        this.refreshAudibleVideoState();
      }
      return;
    }

    this.refreshAudibleVideoState();
    this.schedulePhotoAdvanceIfNeeded();
  }

  private playVideoEntry(entry: MountedVideoEntry | undefined): void {
    if (!entry) return;
    for (const other of this.mountedVideos) {
      if (other !== entry) other.video.pause();
    }

    const result = entry.video.play();
    Promise.resolve(result)
      .then(() => {
        this.refreshAudibleVideoState();
      })
      .catch((err: unknown) => {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        if (!isAbort) {
          this.refreshAudibleVideoState();
          this.options.onPlaybackRejected('Impossible de lancer la lecture vidéo.');
        }
      });
  }

  private schedulePhotoAdvanceIfNeeded(): void {
    if (
      !this.album ||
      this.album.pages.length <= 1 ||
      this.status !== 'playing' ||
      this.mountedVideos.length > 0 ||
      document.hidden
    ) {
      return;
    }

    const spread = computeSpread(
      this.album.pages.length,
      this.currentIndex,
      this.layoutMode,
      this.coverIsolated,
    );
    const containsVideo = spread.indices.some(
      (idx) => this.album?.pages[idx]?.asset.kind === 'video',
    );
    if (containsVideo) {
      return;
    }

    const firstPage = this.album.pages[spread.indices[0] ?? 0];
    const durationMs = firstPage?.slideDurationMs ?? this.album.defaultSlideDurationMs;
    const effectiveDurationMs = Math.max(durationMs, this.pageTurnDurationMs + 300);
    this.slideTimeoutId = setTimeout(() => {
      this.slideTimeoutId = null;
      this.options.onAutoAdvance();
    }, effectiveDurationMs);
  }

  private cancelSlideTimer(): void {
    if (this.slideTimeoutId !== null) {
      clearTimeout(this.slideTimeoutId);
      this.slideTimeoutId = null;
    }
  }

  private teardownVideos(): void {
    for (const entry of this.mountedVideos) {
      entry.video.pause();
      entry.video.removeAttribute('src');
      if (typeof entry.video.load === 'function') {
        try {
          entry.video.load();
        } catch {
          // Environnements restreints
        }
      }
    }
    this.mountedVideos = [];
    this.refreshAudibleVideoState();
  }

  private refreshMuteButton(btn: HTMLButtonElement, muted: boolean): void {
    btn.setAttribute('aria-pressed', String(muted));
    btn.setAttribute('aria-label', muted ? 'Rétablir le son' : 'Couper le son');
    clearChildren(btn);
    btn.appendChild(createSvgIcon(muted ? ICONS.volumeOff : ICONS.volumeOn, 'w-4 h-4'));
  }

  private refreshAudibleVideoState(): void {
    const isAudible =
      this.status === 'playing' &&
      this.mountedVideos.some((entry) => !entry.video.paused && !entry.video.muted);
    if (isAudible !== this.lastAudibleState) {
      this.lastAudibleState = isAudible;
      this.options.onVideoAudioStateChange(isAudible);
    }
  }

  private attachSwipeListeners(): void {
    this.container.addEventListener('pointerdown', (event) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest('button') ||
        target?.closest('input') ||
        target?.closest('.video-controls-bar')
      ) {
        return;
      }
      this.pointerId = event.pointerId;
      this.pointerStartX = event.clientX;
      this.pointerStartY = event.clientY;
      this.isPanning = this.zoom > 1;
    });

    this.container.addEventListener('pointermove', (event) => {
      if (this.pointerId !== event.pointerId || !this.isPanning) return;
      const dx = event.clientX - this.pointerStartX;
      const dy = event.clientY - this.pointerStartY;
      this.pointerStartX = event.clientX;
      this.pointerStartY = event.clientY;
      this.panX += dx;
      this.panY += dy;
      this.applyZoomTransform();
    });

    const endPointer = (event: PointerEvent) => {
      if (this.pointerId !== event.pointerId) return;
      const dx = event.clientX - this.pointerStartX;
      const dy = event.clientY - this.pointerStartY;
      this.pointerId = null;

      if (this.isPanning) {
        this.isPanning = false;
        return;
      }

      if (this.zoom === 1 && Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        this.options.onNavigate(dx < 0 ? 1 : -1);
      }
    };

    this.container.addEventListener('pointerup', endPointer);
    this.container.addEventListener('pointercancel', endPointer);
  }

  private attachDropListeners(): void {
    this.container.addEventListener('dragenter', (event) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      this.dragDepth += 1;
      this.dropOverlay.classList.remove('hidden');
    });

    this.container.addEventListener('dragover', (event) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    });

    this.container.addEventListener('dragleave', () => {
      this.dragDepth = Math.max(0, this.dragDepth - 1);
      if (this.dragDepth === 0) {
        this.dropOverlay.classList.add('hidden');
      }
    });

    this.container.addEventListener('drop', (event) => {
      event.preventDefault();
      this.dragDepth = 0;
      this.dropOverlay.classList.add('hidden');
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length > 0) {
        this.options.onDropFiles(files);
      }
    });
  }
}
