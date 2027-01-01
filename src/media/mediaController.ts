import type { PlaybackStore, PlaybackStoreState } from '../state/playbackStore';
import type { ObjectUrlPool } from './objectUrlPool';

export interface MediaControllerOptions {
  store: PlaybackStore;
  urlPool: ObjectUrlPool;
  videoElement: HTMLVideoElement;
  imageElement: HTMLImageElement;
  onPlaybackRejected?: (message: string) => void;
  onVideoAudioStateChange?: (isPlayingAudibleVideo: boolean) => void;
}

export class MediaController {
  private readonly store: PlaybackStore;
  private readonly urlPool: ObjectUrlPool;
  private readonly videoElement: HTMLVideoElement;
  private readonly imageElement: HTMLImageElement;
  private readonly onPlaybackRejected?: (message: string) => void;
  private readonly onVideoAudioStateChange?: (isPlayingAudibleVideo: boolean) => void;

  private readonly unsubscribeStore: () => void;
  private slideTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private activeItemId: string | null = null;
  private lastPlayingAudibleVideo = false;
  private destroyed = false;

  private readonly handleVideoEnded: () => void;
  private readonly handleVideoError: () => void;
  private readonly handleVideoVolumeChange: () => void;
  private readonly handleImageError: () => void;
  private readonly handleVisibilityChange: () => void;

  constructor(options: MediaControllerOptions) {
    this.store = options.store;
    this.urlPool = options.urlPool;
    this.videoElement = options.videoElement;
    this.imageElement = options.imageElement;
    this.onPlaybackRejected = options.onPlaybackRejected;
    this.onVideoAudioStateChange = options.onVideoAudioStateChange;

    this.handleVideoEnded = () => {
      const current = this.store.getCurrentItem();
      if (current?.kind === 'video' && this.store.getState().status === 'playing') {
        this.notifyVideoAudio(false);
        this.store.advanceAuto();
      }
    };

    this.handleVideoError = () => {
      if (!this.videoElement.getAttribute('src')) {
        return;
      }
      const current = this.store.getCurrentItem();
      if (current?.kind !== 'video') {
        return;
      }
      this.cancelSlideTimer();
      this.notifyVideoAudio(false);
      this.store.setError(
        `Le fichier vidéo « ${current.fileName} » est illisible ou utilise un codec non supporté.`,
      );
    };

    this.handleVideoVolumeChange = () => {
      const current = this.store.getCurrentItem();
      const isAudiblePlaying =
        current?.kind === 'video' &&
        this.store.getState().status === 'playing' &&
        !this.videoElement.muted &&
        !this.videoElement.paused;
      this.notifyVideoAudio(isAudiblePlaying);
    };

    this.handleImageError = () => {
      if (!this.imageElement.getAttribute('src')) {
        return;
      }
      const current = this.store.getCurrentItem();
      if (current?.kind !== 'image') {
        return;
      }
      this.cancelSlideTimer();
      this.notifyVideoAudio(false);
      this.store.setError(`Le fichier image « ${current.fileName} » est illisible ou corrompu.`);
    };

    this.handleVisibilityChange = () => {
      if (this.destroyed) {
        return;
      }
      if (document.hidden) {
        this.cancelSlideTimer();
      } else {
        this.scheduleImageAdvanceIfNeeded(this.store.getState());
      }
    };

    this.videoElement.addEventListener('ended', this.handleVideoEnded);
    this.videoElement.addEventListener('error', this.handleVideoError);
    this.videoElement.addEventListener('volumechange', this.handleVideoVolumeChange);
    this.imageElement.addEventListener('error', this.handleImageError);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.unsubscribeStore = this.store.subscribe((state) => {
      this.render(state);
    });

    this.render(this.store.getState());
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;

    this.unsubscribeStore();
    this.cancelSlideTimer();
    this.videoElement.removeEventListener('ended', this.handleVideoEnded);
    this.videoElement.removeEventListener('error', this.handleVideoError);
    this.videoElement.removeEventListener('volumechange', this.handleVideoVolumeChange);
    this.imageElement.removeEventListener('error', this.handleImageError);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    this.resetVideoElement();
    this.resetImageElement();
    this.activeItemId = null;
    this.notifyVideoAudio(false);
    this.urlPool.revokeAll();
  }

  private render(state: PlaybackStoreState): void {
    if (this.destroyed) {
      return;
    }

    this.cancelSlideTimer();

    const item = state.items[state.currentIndex] ?? null;
    if (!item) {
      this.resetVideoElement();
      this.resetImageElement();
      this.activeItemId = null;
      this.notifyVideoAudio(false);
      this.urlPool.revokeAll();
      return;
    }

    if (state.status === 'error') {
      this.videoElement.pause();
      this.videoElement.classList.add('hidden');
      this.imageElement.classList.add('hidden');
      this.activeItemId = null;
      this.notifyVideoAudio(false);
      return;
    }

    this.urlPool.syncWindow(state.items, state.currentIndex, 1);

    if (item.kind === 'image') {
      this.resetVideoElement();
      this.notifyVideoAudio(false);

      if (this.activeItemId !== item.id) {
        this.imageElement.src = this.urlPool.getUrl(item);
        this.imageElement.alt = item.fileName;
        this.activeItemId = item.id;
      }

      this.imageElement.classList.remove('hidden');
      this.scheduleImageAdvanceIfNeeded(state);
      return;
    }

    // Média vidéo : aucun minuteur de diaporama concurrent
    this.resetImageElement();
    this.videoElement.classList.remove('hidden');

    if (this.activeItemId !== item.id) {
      this.videoElement.src = this.urlPool.getUrl(item);
      this.safeVideoLoad();
      this.activeItemId = item.id;
    }

    if (state.status === 'playing') {
      const targetItemId = item.id;
      const playPromise = this.videoElement.play();
      Promise.resolve(playPromise)
        .then(() => {
          if (this.destroyed) {
            return;
          }
          const latest = this.store.getState();
          const latestItem = latest.items[latest.currentIndex];
          if (latest.status === 'playing' && latestItem?.id === targetItemId) {
            this.notifyVideoAudio(!this.videoElement.muted);
          }
        })
        .catch((err: unknown) => {
          if (this.destroyed) {
            return;
          }
          const isAbort = err instanceof DOMException && err.name === 'AbortError';
          if (isAbort) {
            return;
          }
          this.notifyVideoAudio(false);
          this.onPlaybackRejected?.('Impossible de lancer la lecture vidéo.');
        });
    } else if (state.status === 'stopped') {
      this.videoElement.pause();
      this.videoElement.currentTime = 0;
      this.notifyVideoAudio(false);
    } else {
      this.videoElement.pause();
      this.notifyVideoAudio(false);
    }
  }

  private scheduleImageAdvanceIfNeeded(state: PlaybackStoreState): void {
    const item = state.items[state.currentIndex];
    if (
      item?.kind === 'image' &&
      state.status === 'playing' &&
      state.items.length > 1 &&
      !document.hidden
    ) {
      this.slideTimeoutId = setTimeout(() => {
        this.slideTimeoutId = null;
        this.store.advanceAuto();
      }, state.slideDurationMs);
    }
  }

  private cancelSlideTimer(): void {
    if (this.slideTimeoutId !== null) {
      clearTimeout(this.slideTimeoutId);
      this.slideTimeoutId = null;
    }
  }

  private resetVideoElement(): void {
    this.videoElement.pause();
    if (this.videoElement.getAttribute('src')) {
      this.videoElement.removeAttribute('src');
      this.safeVideoLoad();
    }
    this.videoElement.classList.add('hidden');
  }

  private resetImageElement(): void {
    if (this.imageElement.getAttribute('src')) {
      this.imageElement.removeAttribute('src');
    }
    this.imageElement.classList.add('hidden');
  }

  private safeVideoLoad(): void {
    if (typeof this.videoElement.load === 'function') {
      try {
        this.videoElement.load();
      } catch {
        // Certains environnements de test n'implémentent pas pleinement HTMLMediaElement.load
      }
    }
  }

  private notifyVideoAudio(isPlayingAudibleVideo: boolean): void {
    if (this.lastPlayingAudibleVideo !== isPlayingAudibleVideo) {
      this.lastPlayingAudibleVideo = isPlayingAudibleVideo;
      this.onVideoAudioStateChange?.(isPlayingAudibleVideo);
    }
  }
}
