import './styles/main.css';

import { registerSW } from 'virtual:pwa-register';

import { NarrationController } from './audio/narrationController';
import { SoundscapeController } from './audio/soundscapeController';
import {
  computeSpread,
  findNextChapterPage,
  reorderPages,
  rotateDeg,
  stepPage,
} from './book/pagination';
import { generateDemoAlbumPages } from './media/demoAlbum';
import { buildChronologicalChapters, extractExifMetadata } from './media/exifExtractor';
import { isAudioFile, isPdfFile, isZipFile, validateMediaFiles } from './media/fileValidator';
import { ObjectUrlPool } from './media/objectUrlPool';
import { importPdfAsFiles } from './media/pdfImporter';
import { generateImageMetadata, generateVideoMetadata } from './media/thumbnailGenerator';
import { exportAlbumToVideo } from './media/videoExporter';
import { AlbumRepository } from './storage/albumRepository';
import { exportAlbumToZip, importAlbumFromZip } from './storage/zipArchive';
import {
  DEFAULT_APP_SETTINGS,
  type Album,
  type AppSettings,
  type LocalVoiceCommandType,
  type MicStatus,
  type Page,
  type PlaybackStatus,
  type ThemeId,
  type VoiceCommand,
  type VoiceTemplate,
} from './types';
import { BookStage } from './ui/bookStage';
import { clamp, generateId } from './ui/dom';
import { DrawersController } from './ui/drawers';
import { FilmstripDrawer } from './ui/filmstrip';
import { THEME_LABELS, ThemeController } from './ui/themeController';
import { ToastManager } from './ui/toast';
import { VideoExportModal } from './ui/videoExportModal';
import { LocalVoiceAdapter } from './voice/localSpeechAdapter';
import { VoiceController } from './voice/voiceController';

function requireElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Élément DOM introuvable : #${id}`);
  }
  return element as T;
}

const THEME_ORDER: readonly ThemeId[] = ['cinema-dark', 'paper-sepia', 'light', 'adaptive'];

// DOM refs
const albumTitleBadge = requireElement<HTMLElement>('albumTitleBadge');
const statusBadge = requireElement<HTMLElement>('statusBadge');
const statusDot = requireElement<HTMLElement>('statusDot');
const statusText = requireElement<HTMLElement>('statusText');
const bookStageEl = requireElement<HTMLElement>('bookStage');
const toastEl = requireElement<HTMLElement>('toast');
const kioskExitBtn = requireElement<HTMLButtonElement>('kioskExitBtn');
const filmstripDrawerEl = requireElement<HTMLElement>('filmstripDrawer');
const filmstripInnerEl = requireElement<HTMLElement>('filmstripInner');
const drawerBackdrop = requireElement<HTMLElement>('drawerBackdrop');
const videoExportBackdrop = requireElement<HTMLElement>('videoExportBackdrop');

const libraryBtn = requireElement<HTMLButtonElement>('libraryBtn');
const tocBtn = requireElement<HTMLButtonElement>('tocBtn');
const filmstripBtn = requireElement<HTMLButtonElement>('filmstripBtn');
const settingsBtn = requireElement<HTMLButtonElement>('settingsBtn');
const kioskBtn = requireElement<HTMLButtonElement>('kioskBtn');

const loadBtn = requireElement<HTMLButtonElement>('loadBtn');
const folderBtn = requireElement<HTMLButtonElement>('folderBtn');
const micBtn = requireElement<HTMLButtonElement>('micBtn');
const micLabel = requireElement<HTMLElement>('micLabel');
const fileInput = requireElement<HTMLInputElement>('fileInput');
const folderInput = requireElement<HTMLInputElement>('folderInput');
const zipInput = requireElement<HTMLInputElement>('zipInput');
const musicInput = requireElement<HTMLInputElement>('musicInput');

const prevBtn = requireElement<HTMLButtonElement>('prevBtn');
const nextBtn = requireElement<HTMLButtonElement>('nextBtn');
const pageJumpForm = requireElement<HTMLFormElement>('pageJumpForm');
const pageJumpInput = requireElement<HTMLInputElement>('pageJumpInput');
const pageTotalLabel = requireElement<HTMLElement>('pageTotalLabel');
const playBtn = requireElement<HTMLButtonElement>('playBtn');
const pauseBtn = requireElement<HTMLButtonElement>('pauseBtn');
const stopBtn = requireElement<HTMLButtonElement>('stopBtn');

const layoutToggleBtn = requireElement<HTMLButtonElement>('layoutToggleBtn');
const themeQuickBtn = requireElement<HTMLButtonElement>('themeQuickBtn');
const fullscreenBtn = requireElement<HTMLButtonElement>('fullscreenBtn');
const voiceFeedback = requireElement<HTMLElement>('voiceFeedback');

// Services
const repository = new AlbumRepository();
const toast = new ToastManager(toastEl);
const urlPool = new ObjectUrlPool();
const themeController = new ThemeController(document.body, DEFAULT_APP_SETTINGS.theme);
const soundscape = new SoundscapeController();
const videoExportModal = new VideoExportModal(videoExportBackdrop);

// État applicatif
let settings: AppSettings = { ...DEFAULT_APP_SETTINGS };
let activeAlbum: Album | null = null;
let currentIndex = 0;
let playbackStatus: PlaybackStatus = 'idle';
let kioskMode = false;
let voiceTemplates: VoiceTemplate[] = [];
let enrollingCommand: LocalVoiceCommandType | null = null;
let recordingPageIndex: number | null = null;
let isExportingVideo = false;
let storageSessionOnly = false;
const sessionBlobs = new Map<string, Blob>();
const sessionThumbs = new Map<string, Blob>();
const sessionNotes = new Map<string, Blob>();

function setStatusBadge(label: string, dotColorClass: string): void {
  statusText.textContent = label;
  statusDot.className = `w-2 h-2 rounded-full ${dotColorClass}`;
  statusBadge.classList.remove('opacity-0');
  statusBadge.classList.add('opacity-100');
}

async function resolveBlob(page: Page): Promise<Blob | undefined> {
  const inMemory = sessionBlobs.get(page.asset.blobKey);
  if (inMemory) return inMemory;
  try {
    return await repository.getBlob(page.asset.blobKey);
  } catch {
    return undefined;
  }
}

async function resolveThumbnail(page: Page): Promise<Blob | undefined> {
  const thumbKey = page.asset.thumbnailKey;
  if (thumbKey) {
    const inMemThumb = sessionThumbs.get(thumbKey);
    if (inMemThumb) return inMemThumb;
    try {
      const stored = await repository.getThumbnail(thumbKey);
      if (stored) return stored;
    } catch {
      // Fallback blob complet
    }
  }
  return resolveBlob(page);
}

async function resolveVoiceNote(page: Page): Promise<Blob | undefined> {
  if (!page.voiceNoteKey) return undefined;
  const inMem = sessionNotes.get(page.voiceNoteKey);
  if (inMem) return inMem;
  try {
    return await repository.getVoiceNote(page.voiceNoteKey);
  } catch {
    return undefined;
  }
}

async function persistAlbum(album: Album): Promise<void> {
  album.updatedAt = Date.now();
  if (storageSessionOnly) return;
  const res = await repository.saveAlbum(album);
  if (!res.ok) {
    if (res.quotaExceeded) {
      storageSessionOnly = true;
      toast.show('Espace local saturé : album conservé en mémoire pour cette session.', 4200);
    }
  }
}

async function persistBlob(key: string, blob: Blob): Promise<void> {
  sessionBlobs.set(key, blob);
  if (storageSessionOnly) return;
  const res = await repository.putBlob(key, blob);
  if (!res.ok && res.quotaExceeded) {
    storageSessionOnly = true;
    toast.show('Quota dépassé : bascule temporaire en mémoire vive.', 4200);
  }
}

async function persistThumbnail(key: string, blob: Blob): Promise<void> {
  sessionThumbs.set(key, blob);
  if (storageSessionOnly) return;
  await repository.putThumbnail(key, blob);
}

async function persistSettings(): Promise<void> {
  if (storageSessionOnly) return;
  await repository.saveSettings(settings);
}

// Voix (Web Speech + moteur local hors-ligne)
function updateMicUI(status: MicStatus, message: string): void {
  voiceFeedback.textContent = message;
  micBtn.classList.remove(
    'bg-slate-700',
    'hover:bg-slate-600',
    'bg-red-600',
    'hover:bg-red-500',
    'bg-amber-600',
    'hover:bg-amber-500',
    'mic-active',
    'opacity-50',
    'cursor-not-allowed',
  );

  const localActive = localVoiceAdapter.isListening();
  if (localActive) {
    micBtn.disabled = false;
    micBtn.setAttribute('aria-pressed', 'true');
    micBtn.classList.add('bg-red-600', 'hover:bg-red-500', 'mic-active');
    micLabel.textContent = 'Local ON';
    return;
  }

  if (status === 'unsupported' && settings.voiceEngine !== 'local-offline') {
    micBtn.disabled = false;
    micBtn.setAttribute('aria-pressed', 'false');
    micBtn.classList.add('bg-slate-700', 'hover:bg-slate-600');
    micLabel.textContent = 'Micro OFF';
    return;
  }

  micBtn.disabled = false;
  if (status === 'listening' || status === 'starting') {
    micBtn.setAttribute('aria-pressed', 'true');
    micBtn.classList.add('bg-red-600', 'hover:bg-red-500', 'mic-active');
    micLabel.textContent = status === 'starting' ? 'Micro…' : 'Micro ON';
  } else if (status === 'paused-for-video') {
    micBtn.setAttribute('aria-pressed', 'true');
    micBtn.classList.add('bg-amber-600', 'hover:bg-amber-500');
    micLabel.textContent = 'Micro pause';
  } else {
    micBtn.setAttribute('aria-pressed', 'false');
    micBtn.classList.add('bg-slate-700', 'hover:bg-slate-600');
    micLabel.textContent = 'Micro OFF';
  }
}

const localVoiceAdapter = new LocalVoiceAdapter({
  getTemplates: () => voiceTemplates,
  onMatch: (match) => {
    voiceFeedback.textContent = `Commande locale reconnue : ${match.commandType}`;
    dispatchVoiceCommand({ type: match.commandType });
  },
  onStatusChange: (listening, message) => {
    updateMicUI(listening ? 'listening' : 'off', message);
  },
  onError: (message) => toast.show(message, 3500),
});

const voiceController = new VoiceController({
  onCommand: (cmd) => dispatchVoiceCommand(cmd),
  onStateChange: updateMicUI,
  onTranscript: (transcript, recognized) => {
    voiceFeedback.textContent = recognized
      ? `Commande reconnue : « ${transcript} »`
      : `Entendu (ignoré) : « ${transcript} »`;
  },
  onToast: (message) => toast.show(message),
});

const narration = new NarrationController({
  onAudioActiveChange: (sourceKey, active) => {
    soundscape.setDucked(sourceKey, active);
    if (active) {
      voiceController.pauseForAudioSource(sourceKey, 'Micro en pause pendant la narration.');
    } else {
      voiceController.resumeAfterAudioSource(sourceKey);
    }
  },
  onError: (message) => toast.show(message, 3500),
});

// Scène livre
const bookStage = new BookStage({
  container: bookStageEl,
  urlPool,
  resolveBlob,
  onNavigate: (dir) => navigate(dir),
  onAutoAdvance: () => handleAutoAdvance(),
  onPlaybackRejected: (msg) => toast.show(msg),
  onVideoAudioStateChange: (isAudible) => {
    soundscape.setDucked('video', isAudible);
    if (settings.autoPauseMicOnVideo) {
      if (isAudible) {
        voiceController.pauseForAudioSource(
          'video',
          'Micro en pause pendant la lecture vidéo sonore.',
        );
      } else {
        voiceController.resumeAfterAudioSource('video');
      }
    }
  },
  onDropFiles: (files) => {
    void handleImportedFiles(files, activeAlbum !== null);
  },
  onEditPage: (pageIndex) => {
    if (activeAlbum) drawers.openEditor(activeAlbum, pageIndex);
  },
  onToggleBookmark: (pageIndex) => toggleBookmark(pageIndex),
  onPlayVoiceNote: (page) => {
    void playVoiceNote(page);
  },
  onReadCaption: (page) => {
    narration.speakPage(page);
  },
  onRequestLoadMedia: () => fileInput.click(),
  onRequestDemoAlbum: () => {
    void loadDemoAlbum();
  },
});

// Bande de vignettes
const filmstrip = new FilmstripDrawer({
  container: filmstripInnerEl,
  resolveThumbnail,
  onSelectPage: (index) => goToPage(index),
  onReorderPage: (fromIndex, toIndex) => {
    if (!activeAlbum) return;
    activeAlbum.pages = reorderPages(activeAlbum.pages, fromIndex, toIndex);
    if (currentIndex === fromIndex) {
      currentIndex = toIndex;
    } else if (fromIndex < currentIndex && toIndex >= currentIndex) {
      currentIndex -= 1;
    } else if (fromIndex > currentIndex && toIndex <= currentIndex) {
      currentIndex += 1;
    }
    activeAlbum.lastReadPageIndex = currentIndex;
    void persistAlbum(activeAlbum);
    renderApp(null);
    toast.show('Ordre des pages mis à jour');
  },
  onToggleBookmark: (index) => toggleBookmark(index),
  onClose: () => toggleFilmstrip(false),
});

// Tiroirs (Bibliothèque, Sommaire, Éditeur, Réglages)
const drawers = new DrawersController(drawerBackdrop, {
  onSelectAlbum: (albumId) => {
    void openAlbumById(albumId);
  },
  onCreateAlbum: (title) => {
    void createEmptyAlbum(title);
  },
  onRenameAlbum: (albumId, title) => {
    void renameAlbum(albumId, title);
  },
  onDeleteAlbum: (albumId) => {
    void deleteAlbum(albumId);
  },
  onLoadDemo: () => {
    drawers.close();
    void loadDemoAlbum();
  },
  onImportZip: () => zipInput.click(),
  onExportZip: () => {
    void handleExportZip();
  },
  onExportVideo: () => {
    void handleExportVideo();
  },
  onClearAllStorage: () => {
    void handleClearAllStorage();
  },
  onSelectPageIndex: (index) => goToPage(index),
  onAutoGroupExif: () => {
    if (!activeAlbum || activeAlbum.pages.length === 0) return;
    activeAlbum.pages = buildChronologicalChapters(activeAlbum.pages);
    currentIndex = 0;
    activeAlbum.lastReadPageIndex = 0;
    void persistAlbum(activeAlbum);
    renderApp(null);
    drawers.openToc(activeAlbum);
    toast.show('Album regroupé par date chronologique.');
  },
  onSavePageEdit: (pageIndex, patch) => {
    if (!activeAlbum || !activeAlbum.pages[pageIndex]) return;
    const page = activeAlbum.pages[pageIndex];
    activeAlbum.pages[pageIndex] = { ...page, ...patch };
    void persistAlbum(activeAlbum);
    renderApp(null);
    toast.show('Page enregistrée.');
  },
  onRotatePage: (pageIndex, delta) => {
    if (!activeAlbum || !activeAlbum.pages[pageIndex]) return;
    const page = activeAlbum.pages[pageIndex];
    const nextRotation = rotateDeg(page.rotationDeg, delta);
    activeAlbum.pages[pageIndex] = {
      ...page,
      rotationDeg: nextRotation,
    };
    void persistAlbum(activeAlbum);
    renderApp(null);
    toast.show(`Rotation : ${nextRotation}°`);
  },
  onSetCoverPage: (pageIndex) => {
    if (!activeAlbum || !activeAlbum.pages[pageIndex]) return;
    const pageId = activeAlbum.pages[pageIndex].id;
    activeAlbum.pages = reorderPages(activeAlbum.pages, pageIndex, 0);
    activeAlbum.coverPageId = pageId;
    currentIndex = 0;
    activeAlbum.lastReadPageIndex = 0;
    void persistAlbum(activeAlbum);
    renderApp(null);
    drawers.openEditor(activeAlbum, 0);
    toast.show('Couverture définie en page 1.');
  },
  onDeletePage: (pageIndex) => {
    void deletePageAt(pageIndex);
  },
  onRecordVoiceNote: (pageIndex) => {
    void startVoiceNoteRecording(pageIndex);
  },
  onStopVoiceNoteRecording: () => {
    void stopVoiceNoteRecording();
  },
  onPlayVoiceNote: (page) => {
    void playVoiceNote(page);
  },
  onDeleteVoiceNote: (pageIndex) => {
    void deleteVoiceNoteAt(pageIndex);
  },
  onUpdateSettings: (patch) => {
    applySettingsPatch(patch);
    if (drawers.getActiveDrawer() === 'settings') {
      drawers.openSettings(
        settings,
        voiceTemplates,
        soundscape.getBackgroundTrackName(),
        enrollingCommand,
      );
    }
  },
  onPickBgMusic: () => musicInput.click(),
  onStopBgMusic: () => {
    soundscape.stopBackgroundMusic();
    toast.show('Musique de fond arrêtée.');
    if (drawers.getActiveDrawer() === 'settings') {
      drawers.openSettings(settings, voiceTemplates, null);
    }
  },
  onEnrollVoiceTemplate: (commandType) => {
    void enrollLocalCommand(commandType);
  },
  onDeleteVoiceTemplate: (templateId) => {
    void deleteVoiceTemplate(templateId);
  },
  onClose: () => {
    if (narration.isRecording()) {
      void stopVoiceNoteRecording();
    }
  },
});

function renderApp(turnDirection: 1 | -1 | null = null): void {
  const total = activeAlbum?.pages.length ?? 0;

  if (activeAlbum) {
    albumTitleBadge.textContent = activeAlbum.title;
    albumTitleBadge.classList.remove('hidden');
    currentIndex = total > 0 ? clamp(currentIndex, 0, total - 1) : 0;
  } else {
    albumTitleBadge.classList.add('hidden');
    currentIndex = 0;
  }

  const spread = computeSpread(total, currentIndex, settings.layoutMode, settings.coverIsolated);
  pageJumpInput.value = total > 0 ? String((spread.indices[0] ?? 0) + 1) : '0';
  pageJumpInput.max = String(Math.max(1, total));
  pageTotalLabel.textContent = `/ ${total}`;

  layoutToggleBtn.textContent = settings.layoutMode === 'spread' ? 'Double page' : 'Page simple';
  layoutToggleBtn.setAttribute('aria-pressed', String(settings.layoutMode === 'spread'));
  themeQuickBtn.textContent = THEME_LABELS[settings.theme];

  const currentPage = activeAlbum?.pages[currentIndex];
  themeController.setPageDominantColor(currentPage?.dominantColor);

  bookStage.update({
    album: activeAlbum,
    currentIndex,
    layoutMode: settings.layoutMode,
    coverIsolated: settings.coverIsolated,
    status: playbackStatus,
    turnDirection,
  });

  filmstrip.update(activeAlbum, spread.indices);

  if (total === 0) {
    statusBadge.classList.remove('opacity-100');
    statusBadge.classList.add('opacity-0');
  } else if (playbackStatus === 'playing') {
    setStatusBadge(
      currentPage?.asset.kind === 'video' ? 'Lecture vidéo' : 'Diaporama actif',
      'bg-emerald-400',
    );
  } else if (playbackStatus === 'paused') {
    setStatusBadge('En pause', 'bg-amber-400');
  } else if (playbackStatus === 'stopped') {
    setStatusBadge('Arrêté', 'bg-rose-500');
  } else {
    setStatusBadge(spread.label, 'bg-sky-400');
  }
}

function applySettingsPatch(patch: Partial<AppSettings>): void {
  settings = { ...settings, ...patch };
  themeController.setTheme(settings.theme);
  bookStage.setPageTurnDuration(settings.pageTurnDurationMs);
  soundscape.setPageTurnEnabled(settings.pageTurnSound);
  soundscape.setMusicVolume(settings.bgMusicVolume);
  voiceController.setWakeWord(settings.wakeWordEnabled ? settings.wakeWord : undefined);

  if (activeAlbum && patch.slideDurationMs !== undefined) {
    activeAlbum.defaultSlideDurationMs = patch.slideDurationMs;
    void persistAlbum(activeAlbum);
  }

  void persistSettings();
  renderApp(null);
}

function navigate(direction: 1 | -1): void {
  if (!activeAlbum || activeAlbum.pages.length === 0) {
    toast.show('Aucun album chargé.');
    return;
  }

  const nextIdx = stepPage(
    currentIndex,
    direction,
    activeAlbum.pages.length,
    settings.layoutMode,
    settings.coverIsolated,
  );
  if (nextIdx === currentIndex) return;

  currentIndex = nextIdx;
  activeAlbum.lastReadPageIndex = currentIndex;
  soundscape.playPageTurnSound();
  void persistAlbum(activeAlbum);
  renderApp(direction);

  const page = activeAlbum.pages[currentIndex];
  if (page && settings.ttsAutoRead) {
    narration.speakPage(page);
  }
}

function goToPage(targetIndex: number): void {
  if (!activeAlbum || activeAlbum.pages.length === 0) {
    toast.show('Aucun album chargé.');
    return;
  }
  const bounded = clamp(Math.floor(targetIndex), 0, activeAlbum.pages.length - 1);
  const dir: 1 | -1 | null = bounded > currentIndex ? 1 : bounded < currentIndex ? -1 : null;
  currentIndex = bounded;
  activeAlbum.lastReadPageIndex = currentIndex;
  if (dir !== null) soundscape.playPageTurnSound();
  void persistAlbum(activeAlbum);
  renderApp(dir);
}

function handleAutoAdvance(): void {
  if (!activeAlbum || activeAlbum.pages.length === 0 || playbackStatus !== 'playing') return;

  const nextIdx = stepPage(
    currentIndex,
    1,
    activeAlbum.pages.length,
    settings.layoutMode,
    settings.coverIsolated,
  );
  if (nextIdx === currentIndex) {
    // Reboucle au début ou arrête si page unique
    if (activeAlbum.pages.length <= 1) {
      playbackStatus = 'stopped';
      renderApp(null);
      return;
    }
    currentIndex = 0;
  } else {
    currentIndex = nextIdx;
  }

  activeAlbum.lastReadPageIndex = currentIndex;
  soundscape.playPageTurnSound();
  void persistAlbum(activeAlbum);
  renderApp(1);
}

function handlePlay(): void {
  if (!activeAlbum || activeAlbum.pages.length === 0) {
    toast.show('Aucun fichier chargé. Cliquez sur « Chargement » ou sur l’album démo.');
    return;
  }
  playbackStatus = 'playing';
  renderApp(null);
  toast.show(
    activeAlbum.pages[currentIndex]?.asset.kind === 'video' ? 'Lecture' : 'Diaporama démarré',
  );
}

function handlePause(): void {
  if (!activeAlbum || activeAlbum.pages.length === 0) {
    toast.show('Aucun fichier chargé.');
    return;
  }
  playbackStatus = 'paused';
  narration.stopSpeech();
  narration.stopNotePlayback();
  renderApp(null);
  toast.show('Pause');
}

function handleStop(): void {
  if (!activeAlbum || activeAlbum.pages.length === 0) {
    toast.show('Aucun fichier chargé.');
    return;
  }
  playbackStatus = 'stopped';
  currentIndex = 0;
  activeAlbum.lastReadPageIndex = 0;
  narration.stopSpeech();
  narration.stopNotePlayback();
  void persistAlbum(activeAlbum);
  renderApp(-1);
  toast.show('Stop (retour au début)');
}

function toggleBookmark(pageIndex: number): void {
  if (!activeAlbum || !activeAlbum.pages[pageIndex]) return;
  const page = activeAlbum.pages[pageIndex];
  const nextVal = !page.isBookmarked;
  activeAlbum.pages[pageIndex] = { ...page, isBookmarked: nextVal };
  void persistAlbum(activeAlbum);
  renderApp(null);
  toast.show(nextVal ? 'Marque-page ajouté' : 'Marque-page retiré');
}

function toggleFilmstrip(force?: boolean): void {
  const next = force !== undefined ? force : !filmstrip.getIsOpen();
  filmstrip.setOpen(next);
  filmstripDrawerEl.classList.toggle('hidden', !next);
  filmstripBtn.setAttribute('aria-pressed', String(next));
}

function toggleFullscreen(force?: boolean): void {
  const shouldEnter = force !== undefined ? force : !document.fullscreenElement;
  if (shouldEnter) {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => {
        toast.show('Mode plein écran refusé par le navigateur.');
      });
    }
  } else if (document.fullscreenElement && document.exitFullscreen) {
    void document.exitFullscreen().catch(() => undefined);
  }
}

function toggleKiosk(force?: boolean): void {
  kioskMode = force !== undefined ? force : !kioskMode;
  document.body.classList.toggle('kiosk-mode', kioskMode);
  kioskBtn.setAttribute('aria-pressed', String(kioskMode));
  kioskExitBtn.classList.toggle('hidden', !kioskMode);
  if (kioskMode) {
    drawers.close();
    toggleFilmstrip(false);
    toggleFullscreen(true);
    toast.show('Mode kiosque actif (Échap pour quitter).');
  } else {
    toggleFullscreen(false);
  }
}

function dispatchVoiceCommand(command: VoiceCommand): void {
  switch (command.type) {
    case 'NEXT_PAGE':
      navigate(1);
      break;
    case 'PREV_PAGE':
      navigate(-1);
      break;
    case 'FIRST_PAGE':
      goToPage(0);
      break;
    case 'LAST_PAGE':
      if (activeAlbum) goToPage(activeAlbum.pages.length - 1);
      break;
    case 'GO_TO_PAGE':
      goToPage(command.pageNumber - 1);
      break;
    case 'NEXT_CHAPTER': {
      if (!activeAlbum) break;
      const target = findNextChapterPage(activeAlbum.pages, currentIndex);
      if (target !== null) goToPage(target);
      break;
    }
    case 'OPEN_TOC':
      drawers.openToc(activeAlbum);
      break;
    case 'READ_CAPTION': {
      const page = activeAlbum?.pages[currentIndex];
      if (page) narration.speakPage(page);
      break;
    }
    case 'PLAY':
      handlePlay();
      break;
    case 'PAUSE':
      handlePause();
      break;
    case 'STOP':
      handleStop();
      break;
    case 'ENTER_FULLSCREEN':
      toggleFullscreen(true);
      break;
    case 'EXIT_FULLSCREEN':
      toggleFullscreen(false);
      break;
    case 'SET_LAYOUT':
      applySettingsPatch({ layoutMode: command.mode });
      break;
    case 'MUTE':
      bookStage.setMuted(true);
      toast.show('Son coupé');
      break;
    case 'UNMUTE':
      bookStage.setMuted(false);
      toast.show('Son rétabli');
      break;
  }
}

async function openLibraryDrawer(): Promise<void> {
  const [albums, estimate] = await Promise.all([
    repository.listAlbums().catch(() => []),
    repository.estimateStorage().catch(() => ({})),
  ]);
  drawers.openLibrary(albums, activeAlbum, estimate, soundscape.getBackgroundTrackName());
}

async function openAlbumById(albumId: string): Promise<void> {
  const loaded = await repository.getAlbum(albumId);
  if (!loaded) {
    toast.show('Album introuvable.');
    return;
  }
  activeAlbum = loaded;
  currentIndex = clamp(loaded.lastReadPageIndex, 0, Math.max(0, loaded.pages.length - 1));
  playbackStatus = 'idle';
  drawers.close();
  renderApp(null);
}

async function createEmptyAlbum(title: string): Promise<void> {
  const now = Date.now();
  const album: Album = {
    id: generateId('album'),
    title,
    pages: [],
    lastReadPageIndex: 0,
    defaultSlideDurationMs: settings.slideDurationMs,
    createdAt: now,
    updatedAt: now,
  };
  activeAlbum = album;
  currentIndex = 0;
  playbackStatus = 'idle';
  await persistAlbum(album);
  renderApp(null);
  await openLibraryDrawer();
  toast.show(`Album « ${title} » créé.`);
}

async function renameAlbum(albumId: string, title: string): Promise<void> {
  if (activeAlbum?.id === albumId) {
    activeAlbum.title = title;
    await persistAlbum(activeAlbum);
    renderApp(null);
    await openLibraryDrawer();
    toast.show('Album renommé.');
  }
}

async function deleteAlbum(albumId: string): Promise<void> {
  await repository.deleteAlbum(albumId);
  if (activeAlbum?.id === albumId) {
    activeAlbum = null;
    currentIndex = 0;
    playbackStatus = 'idle';
    const remaining = await repository.listAlbums();
    if (remaining[0]) {
      activeAlbum = (await repository.getAlbum(remaining[0].id)) ?? null;
    }
  }
  renderApp(null);
  await openLibraryDrawer();
  toast.show('Album supprimé.');
}

async function deletePageAt(pageIndex: number): Promise<void> {
  if (!activeAlbum || !activeAlbum.pages[pageIndex]) return;
  const [removed] = activeAlbum.pages.splice(pageIndex, 1);
  activeAlbum.pages = activeAlbum.pages.map((p, idx) => ({ ...p, order: idx }));
  if (removed) {
    sessionBlobs.delete(removed.asset.blobKey);
    if (!storageSessionOnly) {
      await repository.deleteBlob(removed.asset.blobKey);
      if (removed.asset.thumbnailKey) await repository.deleteThumbnail(removed.asset.thumbnailKey);
      if (removed.voiceNoteKey) await repository.deleteVoiceNote(removed.voiceNoteKey);
    }
  }
  currentIndex = clamp(currentIndex, 0, Math.max(0, activeAlbum.pages.length - 1));
  activeAlbum.lastReadPageIndex = currentIndex;
  await persistAlbum(activeAlbum);
  drawers.close();
  renderApp(null);
  toast.show('Page retirée de l’album.');
}

async function loadDemoAlbum(): Promise<void> {
  toast.show('Préparation de l’album démo…');
  try {
    const blueprints = await generateDemoAlbumPages();
    const now = Date.now();
    const albumId = generateId('album');
    const pages: Page[] = [];

    for (let i = 0; i < blueprints.length; i += 1) {
      const bp = blueprints[i];
      if (!bp) continue;
      const pageId = generateId('page');
      const blobKey = `${albumId}:${pageId}:media`;
      await persistBlob(blobKey, bp.blob);

      const meta = await generateImageMetadata(bp.blob);
      let thumbnailKey: string | undefined;
      if (meta.thumbnail) {
        thumbnailKey = `${albumId}:${pageId}:thumb`;
        await persistThumbnail(thumbnailKey, meta.thumbnail);
      }

      pages.push({
        id: pageId,
        order: i,
        asset: {
          id: generateId('asset'),
          fileName: bp.fileName,
          mimeType: 'image/png',
          kind: 'image',
          sizeBytes: bp.blob.size,
          lastModified: now,
          width: bp.width,
          height: bp.height,
          blobKey,
          thumbnailKey,
        },
        captionTitle: bp.captionTitle,
        caption: bp.caption,
        chapter: bp.chapter,
        dateTaken: bp.dateTaken,
        location: bp.location,
        isBookmarked: i === 0,
        rotationDeg: 0,
        dominantColor: bp.dominantColor,
      });
    }

    const album: Album = {
      id: albumId,
      title: 'Carnet de voyage (Démo)',
      coverPageId: pages[0]?.id,
      pages,
      lastReadPageIndex: 0,
      defaultSlideDurationMs: settings.slideDurationMs,
      createdAt: now,
      updatedAt: now,
    };

    activeAlbum = album;
    currentIndex = 0;
    playbackStatus = 'idle';
    await persistAlbum(album);
    renderApp(null);
    toast.show('Album démo chargé (5 pages, 2 chapitres).');
  } catch {
    toast.show('Impossible de créer l’album démo.');
  }
}

async function handleImportedFiles(files: File[], appendToCurrent: boolean): Promise<void> {
  if (files.length === 0) return;

  // Archive .zip
  const zipFile = files.find(isZipFile);
  if (zipFile && files.length === 1) {
    await handleImportZipFile(zipFile);
    return;
  }

  // Musique de fond si fichier audio seul
  if (files.length === 1 && files[0] && isAudioFile(files[0])) {
    const ok = await soundscape.loadBackgroundMusic(files[0]);
    soundscape.setMusicVolume(settings.bgMusicVolume);
    toast.show(
      ok
        ? `Musique lancée : ${files[0].name}`
        : `Musique chargée : ${files[0].name} (lecture en attente)`,
    );
    return;
  }

  // Séparation PDF vs images/vidéos
  const expandedMediaFiles: File[] = [];
  for (const file of files) {
    if (isPdfFile(file)) {
      toast.show(`Conversion du PDF « ${file.name} »…`, 4000);
      try {
        const pdfPages = await importPdfAsFiles(file, {
          onProgress: (cur, tot) => {
            setStatusBadge(`PDF ${cur}/${tot}`, 'bg-amber-400');
          },
        });
        expandedMediaFiles.push(...pdfPages);
      } catch {
        toast.show(`Impossible d’importer le PDF « ${file.name} ».`);
      }
    } else {
      expandedMediaFiles.push(file);
    }
  }

  const { valid, rejected } = validateMediaFiles(expandedMediaFiles, { sortNaturally: true });
  if (valid.length === 0) {
    toast.show('Aucune photo, vidéo ou PDF valide trouvé. Album actif conservé.');
    return;
  }

  const now = Date.now();
  let targetAlbum = appendToCurrent && activeAlbum ? activeAlbum : null;
  if (!targetAlbum) {
    targetAlbum = {
      id: generateId('album'),
      title: `Album du ${new Date(now).toLocaleDateString('fr-FR')}`,
      pages: [],
      lastReadPageIndex: 0,
      defaultSlideDurationMs: settings.slideDurationMs,
      createdAt: now,
      updatedAt: now,
    };
  }

  const startOrder = targetAlbum.pages.length;
  for (let i = 0; i < valid.length; i += 1) {
    const item = valid[i];
    if (!item) continue;
    const pageId = generateId('page');
    const blobKey = `${targetAlbum.id}:${pageId}:media`;
    await persistBlob(blobKey, item.file);

    const meta =
      item.kind === 'image'
        ? await generateImageMetadata(item.file)
        : await generateVideoMetadata(item.file);
    const exif = item.kind === 'image' ? await extractExifMetadata(item.file) : undefined;

    let thumbnailKey: string | undefined;
    if (meta.thumbnail) {
      thumbnailKey = `${targetAlbum.id}:${pageId}:thumb`;
      await persistThumbnail(thumbnailKey, meta.thumbnail);
    }

    targetAlbum.pages.push({
      id: pageId,
      order: startOrder + i,
      asset: {
        id: item.id,
        fileName: item.fileName,
        mimeType: item.mimeType,
        kind: item.kind,
        sizeBytes: item.sizeBytes,
        lastModified: item.lastModified,
        width: meta.width,
        height: meta.height,
        durationSec: meta.durationSec,
        blobKey,
        thumbnailKey,
      },
      dateTaken: exif?.dateTaken,
      location: exif?.locationLabel,
      isBookmarked: false,
      rotationDeg: 0,
      dominantColor: meta.dominantColor,
      exif,
    });
  }

  if (!targetAlbum.coverPageId) {
    targetAlbum.coverPageId = targetAlbum.pages[0]?.id;
  }

  activeAlbum = targetAlbum;
  if (!appendToCurrent) {
    currentIndex = 0;
  }
  activeAlbum.lastReadPageIndex = currentIndex;
  await persistAlbum(activeAlbum);

  const rejectedMsg = rejected.length > 0 ? ` (${rejected.length} ignoré(s))` : '';
  toast.show(`${valid.length} page(s) ajoutée(s)${rejectedMsg}.`);
  renderApp(null);

  if (activeAlbum.pages[currentIndex]?.asset.kind === 'video') {
    handlePlay();
  }
}

async function handleImportZipFile(file: File): Promise<void> {
  try {
    toast.show(`Import de l’archive « ${file.name} »…`, 4000);
    const imported = await importAlbumFromZip(file, repository, (_pct, label) => {
      setStatusBadge(label, 'bg-amber-400');
    });
    activeAlbum = imported;
    currentIndex = clamp(imported.lastReadPageIndex, 0, Math.max(0, imported.pages.length - 1));
    playbackStatus = 'idle';
    drawers.close();
    renderApp(null);
    toast.show(`Album « ${imported.title} » importé (${imported.pages.length} pages).`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erreur d’import .zip.';
    toast.show(msg, 4200);
  }
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function handleExportZip(): Promise<void> {
  if (!activeAlbum || activeAlbum.pages.length === 0) return;
  try {
    toast.show('Préparation de l’archive .zip…');
    const blob = await exportAlbumToZip(activeAlbum, repository, (_pct, label) => {
      setStatusBadge(label, 'bg-amber-400');
    });
    const safeName = activeAlbum.title.replace(/[^a-zA-Z0-9_-]/g, '_') || 'album';
    triggerDownload(blob, `${safeName}.zip`);
    toast.show('Archive .zip prête et téléchargée.');
    renderApp(null);
  } catch {
    toast.show('Échec de l’export .zip.');
  }
}

async function handleExportVideo(): Promise<void> {
  if (!activeAlbum || activeAlbum.pages.length === 0) return;
  if (isExportingVideo) {
    toast.show('Un export vidéo WebM est déjà en cours.');
    return;
  }
  isExportingVideo = true;
  try {
    toast.show('Génération vidéo WebM en cours…', 4000);
    const blob = await exportAlbumToVideo(activeAlbum, {
      resolveBlob,
      onProgress: (_pct, label) => setStatusBadge(label, 'bg-amber-400'),
    });
    const safeName = activeAlbum.title.replace(/[^a-zA-Z0-9_-]/g, '_') || 'album';
    if (drawers.isOpen()) drawers.close();
    videoExportModal.open(blob, `${safeName}.webm`);
    toast.show('Export vidéo WebM prêt : aperçu ouvert.', 3500);
    renderApp(null);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Échec de l’export vidéo.';
    toast.show(msg, 4000);
  } finally {
    isExportingVideo = false;
  }
}

async function handleClearAllStorage(): Promise<void> {
  await repository.clearAll();
  sessionBlobs.clear();
  sessionThumbs.clear();
  sessionNotes.clear();
  activeAlbum = null;
  currentIndex = 0;
  playbackStatus = 'idle';
  voiceTemplates = [];
  settings = { ...DEFAULT_APP_SETTINGS };
  storageSessionOnly = false;
  themeController.setTheme(settings.theme);
  bookStage.setPageTurnDuration(settings.pageTurnDurationMs);
  drawers.close();
  renderApp(null);
  toast.show('Stockage local intégralement vidé.');
}

async function startVoiceNoteRecording(pageIndex: number): Promise<void> {
  if (!activeAlbum) return;
  recordingPageIndex = pageIndex;
  const ok = await narration.startRecording();
  if (ok) {
    drawers.setRecordingNote(true, { album: activeAlbum, pageIndex });
    toast.show('Enregistrement de la note vocale…');
  }
}

async function stopVoiceNoteRecording(): Promise<void> {
  const pageIndex = recordingPageIndex;
  recordingPageIndex = null;
  const blob = await narration.stopRecording();
  if (!activeAlbum || pageIndex === null || !activeAlbum.pages[pageIndex]) return;
  drawers.setRecordingNote(false, { album: activeAlbum, pageIndex });

  if (blob) {
    const page = activeAlbum.pages[pageIndex];
    const noteKey = `${activeAlbum.id}:${page.id}:note`;
    sessionNotes.set(noteKey, blob);
    if (!storageSessionOnly) {
      await repository.putVoiceNote(noteKey, blob);
    }
    activeAlbum.pages[pageIndex] = { ...page, voiceNoteKey: noteKey };
    await persistAlbum(activeAlbum);
    renderApp(null);
    drawers.openEditor(activeAlbum, pageIndex);
    toast.show('Note vocale enregistrée.');
  }
}

async function playVoiceNote(page: Page): Promise<void> {
  const blob = await resolveVoiceNote(page);
  if (!blob) {
    toast.show('Note vocale introuvable.');
    return;
  }
  await narration.playNote(blob);
}

async function deleteVoiceNoteAt(pageIndex: number): Promise<void> {
  if (!activeAlbum || !activeAlbum.pages[pageIndex]) return;
  const page = activeAlbum.pages[pageIndex];
  if (page.voiceNoteKey) {
    sessionNotes.delete(page.voiceNoteKey);
    if (!storageSessionOnly) {
      await repository.deleteVoiceNote(page.voiceNoteKey);
    }
  }
  activeAlbum.pages[pageIndex] = { ...page, voiceNoteKey: undefined };
  await persistAlbum(activeAlbum);
  renderApp(null);
  drawers.openEditor(activeAlbum, pageIndex);
  toast.show('Note vocale supprimée.');
}

async function enrollLocalCommand(commandType: LocalVoiceCommandType): Promise<void> {
  enrollingCommand = commandType;
  drawers.openSettings(settings, voiceTemplates, soundscape.getBackgroundTrackName(), commandType);
  try {
    const tpl = await localVoiceAdapter.enrollCommand(commandType, 1200);
    if (tpl) {
      voiceTemplates = [...voiceTemplates.filter((t) => t.commandType !== commandType), tpl];
      await repository.saveVoiceTemplates(voiceTemplates);
      toast.show('Gabarit vocal hors-ligne enregistré.');
    }
  } catch {
    toast.show('Enrôlement micro impossible.');
  } finally {
    enrollingCommand = null;
    if (drawers.getActiveDrawer() === 'settings') {
      drawers.openSettings(settings, voiceTemplates, soundscape.getBackgroundTrackName());
    }
  }
}

async function deleteVoiceTemplate(templateId: string): Promise<void> {
  voiceTemplates = voiceTemplates.filter((t) => t.id !== templateId);
  await repository.saveVoiceTemplates(voiceTemplates);
  if (drawers.getActiveDrawer() === 'settings') {
    drawers.openSettings(settings, voiceTemplates, soundscape.getBackgroundTrackName());
  }
  toast.show('Gabarit vocal supprimé.');
}

function toggleVoice(): void {
  const preferLocal =
    settings.voiceEngine === 'local-offline' ||
    (settings.voiceEngine === 'auto' && voiceController.getStatus() === 'unsupported');

  if (preferLocal) {
    if (localVoiceAdapter.isListening()) {
      localVoiceAdapter.stop();
    } else if (voiceTemplates.length === 0) {
      toast.show('Enregistrez d’abord un gabarit vocal dans Réglages → Voix locale.', 3800);
      drawers.openSettings(settings, voiceTemplates, soundscape.getBackgroundTrackName());
    } else {
      void localVoiceAdapter.start();
    }
    return;
  }

  voiceController.toggle();
}

// Connexions UI
libraryBtn.addEventListener('click', () => {
  void openLibraryDrawer();
});
tocBtn.addEventListener('click', () => drawers.openToc(activeAlbum));
filmstripBtn.addEventListener('click', () => toggleFilmstrip());
settingsBtn.addEventListener('click', () =>
  drawers.openSettings(settings, voiceTemplates, soundscape.getBackgroundTrackName()),
);
kioskBtn.addEventListener('click', () => toggleKiosk());
kioskExitBtn.addEventListener('click', () => toggleKiosk(false));

loadBtn.addEventListener('click', () => fileInput.click());
folderBtn.addEventListener('click', () => folderInput.click());
micBtn.addEventListener('click', () => toggleVoice());

fileInput.addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  if (files.length > 0) void handleImportedFiles(files, activeAlbum !== null);
});

folderInput.addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  if (files.length > 0) void handleImportedFiles(files, false);
});

zipInput.addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) void handleImportZipFile(file);
});

musicInput.addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) {
    void soundscape.loadBackgroundMusic(file).then((ok) => {
      soundscape.setMusicVolume(settings.bgMusicVolume);
      toast.show(ok ? `Musique : ${file.name}` : `Musique chargée : ${file.name}`);
      if (drawers.getActiveDrawer() === 'settings') {
        drawers.openSettings(settings, voiceTemplates, soundscape.getBackgroundTrackName());
      }
    });
  }
});

prevBtn.addEventListener('click', () => navigate(-1));
nextBtn.addEventListener('click', () => navigate(1));
playBtn.addEventListener('click', handlePlay);
pauseBtn.addEventListener('click', handlePause);
stopBtn.addEventListener('click', handleStop);

pageJumpForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const num = Number.parseInt(pageJumpInput.value, 10);
  if (Number.isFinite(num)) {
    goToPage(num - 1);
  }
});

layoutToggleBtn.addEventListener('click', () => {
  applySettingsPatch({ layoutMode: settings.layoutMode === 'single' ? 'spread' : 'single' });
});

themeQuickBtn.addEventListener('click', () => {
  const idx = THEME_ORDER.indexOf(settings.theme);
  const nextTheme = THEME_ORDER[(idx + 1) % THEME_ORDER.length] ?? 'cinema-dark';
  applySettingsPatch({ theme: nextTheme });
  toast.show(`Thème : ${THEME_LABELS[nextTheme]}`);
});

fullscreenBtn.addEventListener('click', () => toggleFullscreen());

// Raccourcis clavier complets
window.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement | null;
  const isFormField =
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target?.isContentEditable === true;

  if (event.code === 'Escape') {
    if (videoExportModal.isOpen()) {
      videoExportModal.close();
    } else if (drawers.isOpen()) {
      drawers.close();
    } else if (bookStage.resetZoom()) {
      // zoom réinitialisé
    } else if (kioskMode) {
      toggleKiosk(false);
    } else if (filmstrip.getIsOpen()) {
      toggleFilmstrip(false);
    } else if (document.fullscreenElement) {
      toggleFullscreen(false);
    } else {
      handleStop();
    }
    return;
  }

  if (isFormField) return;

  if (event.code === 'ArrowRight' || event.code === 'PageDown') {
    event.preventDefault();
    navigate(1);
  } else if (event.code === 'ArrowLeft' || event.code === 'PageUp') {
    event.preventDefault();
    navigate(-1);
  } else if (event.code === 'Home') {
    event.preventDefault();
    goToPage(0);
  } else if (event.code === 'End') {
    event.preventDefault();
    if (activeAlbum) goToPage(activeAlbum.pages.length - 1);
  } else if (event.code === 'Space' && !(target instanceof HTMLButtonElement)) {
    event.preventDefault();
    if (playbackStatus === 'playing') handlePause();
    else handlePlay();
  } else if (event.code === 'KeyS') {
    handleStop();
  } else if (event.code === 'KeyF') {
    toggleFullscreen();
  } else if (event.code === 'KeyM') {
    const nextMuted = !bookStage.isMutedState();
    bookStage.setMuted(nextMuted);
    toast.show(nextMuted ? 'Son coupé' : 'Son rétabli');
  } else if (event.code === 'KeyB') {
    toggleBookmark(currentIndex);
  } else if (
    event.code === 'KeyV' &&
    !event.repeat &&
    settings.voiceListenMode === 'push-to-talk'
  ) {
    voiceController.beginPushToTalk();
  }
});

window.addEventListener('keyup', (event) => {
  if (event.code === 'KeyV' && settings.voiceListenMode === 'push-to-talk') {
    voiceController.endPushToTalk();
  }
});

window.addEventListener('beforeunload', () => {
  videoExportModal.destroy();
  bookStage.destroy();
  filmstrip.destroy();
  voiceController.destroy();
  localVoiceAdapter.stop();
  narration.destroy();
  soundscape.destroy();
  toast.destroy();
});

// Initialisation IndexedDB + restauration automatique
async function bootstrap(): Promise<void> {
  try {
    settings = await repository.getSettings();
    themeController.setTheme(settings.theme);
    bookStage.setPageTurnDuration(settings.pageTurnDurationMs);
    soundscape.setPageTurnEnabled(settings.pageTurnSound);
    soundscape.setMusicVolume(settings.bgMusicVolume);
    voiceController.setWakeWord(settings.wakeWordEnabled ? settings.wakeWord : undefined);
    voiceTemplates = await repository.getVoiceTemplates();

    const albums = await repository.listAlbums();
    if (albums[0]) {
      const restored = await repository.getAlbum(albums[0].id);
      if (restored) {
        activeAlbum = restored;
        currentIndex = clamp(restored.lastReadPageIndex, 0, Math.max(0, restored.pages.length - 1));
      }
    }
  } catch {
    storageSessionOnly = true;
    toast.show('IndexedDB indisponible : exécution en mode session.', 3500);
  }

  renderApp(null);

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      registerSW({ immediate: true });
    } catch {
      // Ignorer hors contexte HTTPS/localhost
    }
  }
}

void bootstrap();
