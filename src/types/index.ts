export type MediaKind = 'image' | 'video';

export type LayoutMode = 'single' | 'spread';

export type ThemeId = 'cinema-dark' | 'paper-sepia' | 'light' | 'adaptive';

export type PlaybackMode = 'manual' | 'slideshow';

export type PlaybackStatus = 'idle' | 'playing' | 'paused' | 'stopped' | 'error';

export type MicStatus =
  'unsupported' | 'off' | 'starting' | 'listening' | 'paused-for-video' | 'error-fatal';

export type VoiceErrorKind =
  | 'no-speech'
  | 'not-allowed'
  | 'service-not-allowed'
  | 'audio-capture'
  | 'network'
  | 'aborted'
  | 'other';

export interface MediaItem {
  id: string;
  file: File;
  fileName: string;
  mimeType: string;
  kind: MediaKind;
  sizeBytes: number;
  lastModified: number;
}

export interface MediaAsset {
  id: string;
  fileName: string;
  mimeType: string;
  kind: MediaKind;
  sizeBytes: number;
  lastModified: number;
  width?: number;
  height?: number;
  durationSec?: number;
  blobKey: string;
  thumbnailKey?: string;
}

export interface Page {
  id: string;
  order: number;
  asset: MediaAsset;
  caption?: string;
  isBookmarked: boolean;
  slideDurationMs?: number;
}

export interface Album {
  id: string;
  title: string;
  coverPageId?: string;
  pages: Page[];
  lastReadPageIndex: number;
  defaultSlideDurationMs: number;
  createdAt: number;
  updatedAt: number;
}

export interface PlaybackState {
  status: PlaybackStatus;
  mode: PlaybackMode;
  currentPageIndex: number;
  isMuted: boolean;
  volume: number;
  currentTimeSec: number;
  durationSec: number;
  errorMessage?: string;
}

export type VoiceCommand =
  | { type: 'NEXT_PAGE' }
  | { type: 'PREV_PAGE' }
  | { type: 'FIRST_PAGE' }
  | { type: 'LAST_PAGE' }
  | { type: 'GO_TO_PAGE'; pageNumber: number }
  | { type: 'PLAY' }
  | { type: 'PAUSE' }
  | { type: 'STOP' }
  | { type: 'ENTER_FULLSCREEN' }
  | { type: 'EXIT_FULLSCREEN' }
  | { type: 'SET_LAYOUT'; mode: LayoutMode }
  | { type: 'MUTE' }
  | { type: 'UNMUTE' };
