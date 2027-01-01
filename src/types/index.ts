export type MediaKind = 'image' | 'video';

export type LayoutMode = 'single' | 'spread';

export type ThemeId = 'cinema-dark' | 'paper-sepia' | 'light' | 'adaptive';

export type PlaybackMode = 'manual' | 'slideshow';

export type PlaybackStatus = 'idle' | 'playing' | 'paused' | 'stopped' | 'error';

export type RotationDeg = 0 | 90 | 180 | 270;

export type VoiceEngineMode = 'auto' | 'web-speech' | 'local-offline';

export type VoiceListenMode = 'continuous' | 'push-to-talk';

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

export interface ExifMetadata {
  dateTaken?: string;
  isoDate?: string;
  camera?: string;
  latitude?: number;
  longitude?: number;
  locationLabel?: string;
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
  captionTitle?: string;
  caption?: string;
  chapter?: string;
  dateTaken?: string;
  location?: string;
  isBookmarked: boolean;
  rotationDeg: RotationDeg;
  slideDurationMs?: number;
  voiceNoteKey?: string;
  dominantColor?: string;
  exif?: ExifMetadata;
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

export interface AlbumSummary {
  id: string;
  title: string;
  coverPageId?: string;
  pageCount: number;
  lastReadPageIndex: number;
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

export interface AppSettings {
  theme: ThemeId;
  layoutMode: LayoutMode;
  slideDurationMs: number;
  pageTurnDurationMs: number;
  coverIsolated: boolean;
  pageTurnSound: boolean;
  ttsAutoRead: boolean;
  voiceEngine: VoiceEngineMode;
  voiceListenMode: VoiceListenMode;
  wakeWordEnabled: boolean;
  wakeWord: string;
  autoPauseMicOnVideo: boolean;
  bgMusicVolume: number;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'cinema-dark',
  layoutMode: 'single',
  slideDurationMs: 4000,
  pageTurnDurationMs: 1000,
  coverIsolated: true,
  pageTurnSound: true,
  ttsAutoRead: false,
  voiceEngine: 'auto',
  voiceListenMode: 'continuous',
  wakeWordEnabled: false,
  wakeWord: 'livre',
  autoPauseMicOnVideo: true,
  bgMusicVolume: 0.35,
};

export type VoiceCommand =
  | { type: 'NEXT_PAGE' }
  | { type: 'PREV_PAGE' }
  | { type: 'FIRST_PAGE' }
  | { type: 'LAST_PAGE' }
  | { type: 'GO_TO_PAGE'; pageNumber: number }
  | { type: 'NEXT_CHAPTER' }
  | { type: 'OPEN_TOC' }
  | { type: 'READ_CAPTION' }
  | { type: 'PLAY' }
  | { type: 'PAUSE' }
  | { type: 'STOP' }
  | { type: 'ENTER_FULLSCREEN' }
  | { type: 'EXIT_FULLSCREEN' }
  | { type: 'SET_LAYOUT'; mode: LayoutMode }
  | { type: 'MUTE' }
  | { type: 'UNMUTE' };

export type LocalVoiceCommandType = 'NEXT_PAGE' | 'PREV_PAGE' | 'PLAY' | 'PAUSE' | 'STOP';

export interface VoiceTemplate {
  id: string;
  commandType: LocalVoiceCommandType;
  frames: number[][];
  createdAt: number;
}

export interface AlbumZipPageEntry {
  order: number;
  mediaPath: string;
  fileName: string;
  mimeType: string;
  kind: MediaKind;
  sizeBytes: number;
  lastModified: number;
  width?: number;
  height?: number;
  durationSec?: number;
  captionTitle?: string;
  caption?: string;
  chapter?: string;
  dateTaken?: string;
  location?: string;
  isBookmarked: boolean;
  rotationDeg: RotationDeg;
  slideDurationMs?: number;
  dominantColor?: string;
  exif?: ExifMetadata;
  voiceNotePath?: string;
  isCover?: boolean;
}

export interface AlbumZipManifest {
  schemaVersion: 1;
  title: string;
  defaultSlideDurationMs: number;
  lastReadPageIndex: number;
  createdAt: number;
  updatedAt: number;
  pages: AlbumZipPageEntry[];
}
