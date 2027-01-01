import type { MediaItem, PlaybackMode, PlaybackStatus } from '../types';

export interface PlaybackStoreState {
  items: readonly MediaItem[];
  currentIndex: number;
  status: PlaybackStatus;
  mode: PlaybackMode;
  slideDurationMs: number;
  errorMessage: string | null;
}

export type PlaybackListener = (state: PlaybackStoreState) => void;

export const DEFAULT_SLIDE_DURATION_MS = 4000;

export class PlaybackStore {
  private state: PlaybackStoreState;
  private readonly listeners = new Set<PlaybackListener>();

  constructor(slideDurationMs = DEFAULT_SLIDE_DURATION_MS) {
    this.state = {
      items: [],
      currentIndex: 0,
      status: 'idle',
      mode: 'manual',
      slideDurationMs,
      errorMessage: null,
    };
  }

  getState(): PlaybackStoreState {
    return this.state;
  }

  getCurrentItem(): MediaItem | null {
    return this.state.items[this.state.currentIndex] ?? null;
  }

  subscribe(listener: PlaybackListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  loadItems(validItems: readonly MediaItem[]): boolean {
    if (validItems.length === 0) {
      return false;
    }

    this.update({
      items: [...validItems],
      currentIndex: 0,
      status: 'idle',
      mode: 'manual',
      errorMessage: null,
    });
    return true;
  }

  play(): boolean {
    if (this.state.items.length === 0) {
      return false;
    }

    this.update({
      status: 'playing',
      mode: this.state.items.length > 1 ? 'slideshow' : 'manual',
      errorMessage: null,
    });
    return true;
  }

  pause(): boolean {
    if (this.state.items.length === 0) {
      return false;
    }

    this.update({
      status: 'paused',
    });
    return true;
  }

  stop(): boolean {
    if (this.state.items.length === 0) {
      return false;
    }

    this.update({
      currentIndex: 0,
      status: 'stopped',
      mode: 'manual',
      errorMessage: null,
    });
    return true;
  }

  goTo(index: number): boolean {
    const len = this.state.items.length;
    if (len === 0) {
      return false;
    }

    const wrappedIndex = ((index % len) + len) % len;
    const nextStatus: PlaybackStatus =
      this.state.status === 'error' || this.state.status === 'stopped' ? 'idle' : this.state.status;

    this.update({
      currentIndex: wrappedIndex,
      status: nextStatus,
      errorMessage: null,
    });
    return true;
  }

  next(): boolean {
    return this.goTo(this.state.currentIndex + 1);
  }

  prev(): boolean {
    return this.goTo(this.state.currentIndex - 1);
  }

  advanceAuto(): boolean {
    const len = this.state.items.length;
    if (len === 0 || this.state.status !== 'playing') {
      return false;
    }

    if (len <= 1) {
      this.update({
        status: 'stopped',
        mode: 'manual',
      });
      return true;
    }

    this.update({
      currentIndex: (this.state.currentIndex + 1) % len,
      status: 'playing',
      mode: 'slideshow',
      errorMessage: null,
    });
    return true;
  }

  setError(message: string): void {
    this.update({
      status: 'error',
      errorMessage: message,
    });
  }

  private update(patch: Partial<PlaybackStoreState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}
