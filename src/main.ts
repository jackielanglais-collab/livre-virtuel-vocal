import './styles/main.css';

import { validateMediaFiles } from './media/fileValidator';
import { MediaController } from './media/mediaController';
import { ObjectUrlPool } from './media/objectUrlPool';
import { PlaybackStore, type PlaybackStoreState } from './state/playbackStore';
import type { MicStatus, VoiceCommand } from './types';
import { AmbianceController } from './ui/ambianceController';
import { ToastManager } from './ui/toast';
import { VoiceController } from './voice/voiceController';

function requireElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Élément DOM introuvable : #${id}`);
  }
  return element as T;
}

const loadBtn = requireElement<HTMLButtonElement>('loadBtn');
const fileInput = requireElement<HTMLInputElement>('fileInput');
const placeholder = requireElement<HTMLElement>('placeholder');
const videoPlayer = requireElement<HTMLVideoElement>('videoPlayer');
const imageViewer = requireElement<HTMLImageElement>('imageViewer');
const mediaError = requireElement<HTMLElement>('mediaError');
const mediaErrorText = requireElement<HTMLElement>('mediaErrorText');
const statusBadge = requireElement<HTMLElement>('statusBadge');
const statusDot = requireElement<HTMLElement>('statusDot');
const statusText = requireElement<HTMLElement>('statusText');
const fileInfoBadge = requireElement<HTMLElement>('fileInfoBadge');
const toastEl = requireElement<HTMLElement>('toast');
const voiceFeedback = requireElement<HTMLElement>('voiceFeedback');

const micBtn = requireElement<HTMLButtonElement>('micBtn');
const micLabel = requireElement<HTMLElement>('micLabel');
const prevBtn = requireElement<HTMLButtonElement>('prevBtn');
const playBtn = requireElement<HTMLButtonElement>('playBtn');
const pauseBtn = requireElement<HTMLButtonElement>('pauseBtn');
const stopBtn = requireElement<HTMLButtonElement>('stopBtn');
const nextBtn = requireElement<HTMLButtonElement>('nextBtn');
const colorToggleBtn = requireElement<HTMLButtonElement>('colorToggleBtn');
const changeColorBtn = requireElement<HTMLButtonElement>('changeColorBtn');

const toast = new ToastManager(toastEl);
const store = new PlaybackStore();
const urlPool = new ObjectUrlPool();

function setStatusBadge(label: string, dotColorClass: string): void {
  statusText.textContent = label;
  statusDot.className = `w-2 h-2 rounded-full ${dotColorClass}`;
  statusBadge.classList.remove('opacity-0');
  statusBadge.classList.add('opacity-100');
}

function updateUI(state: PlaybackStoreState): void {
  const currentItem = state.items[state.currentIndex] ?? null;
  if (!currentItem) {
    placeholder.classList.remove('hidden');
    fileInfoBadge.classList.add('hidden');
    mediaError.classList.add('hidden');
    return;
  }

  placeholder.classList.add('hidden');
  fileInfoBadge.classList.remove('hidden');
  fileInfoBadge.textContent =
    state.items.length > 1
      ? `${state.currentIndex + 1}/${state.items.length} — ${currentItem.fileName}`
      : currentItem.fileName;

  if (state.status === 'error') {
    mediaError.classList.remove('hidden');
    mediaErrorText.textContent =
      state.errorMessage ?? `Le média « ${currentItem.fileName} » n’a pas pu être lu.`;
    setStatusBadge('Erreur média', 'bg-rose-400');
    return;
  }

  mediaError.classList.add('hidden');

  if (state.status === 'playing') {
    setStatusBadge(
      currentItem.kind === 'video'
        ? 'Lecture vidéo'
        : state.items.length > 1
          ? 'Diaporama en lecture'
          : 'Image affichée',
      'bg-emerald-400',
    );
  } else if (state.status === 'paused') {
    setStatusBadge(
      currentItem.kind === 'video' ? 'En pause' : 'Diaporama en pause',
      'bg-amber-400',
    );
  } else if (state.status === 'stopped') {
    setStatusBadge('Arrêté', 'bg-rose-500');
  } else {
    setStatusBadge(
      currentItem.kind === 'video' ? 'Vidéo chargée' : 'Image affichée',
      currentItem.kind === 'video' ? 'bg-amber-300' : 'bg-sky-400',
    );
  }
}

store.subscribe(updateUI);

function updateMicButton(status: MicStatus, message: string): void {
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

  if (status === 'unsupported') {
    micBtn.disabled = true;
    micBtn.setAttribute('aria-pressed', 'false');
    micBtn.classList.add('bg-slate-700', 'opacity-50', 'cursor-not-allowed');
    micLabel.textContent = 'Micro indispo';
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

function handlePlay(): void {
  if (!store.play()) {
    toast.show('Aucun fichier chargé. Cliquez sur « Chargement ».');
    setStatusBadge('Aucun média', 'bg-rose-400');
    return;
  }
  const current = store.getCurrentItem();
  if (current?.kind === 'image' && store.getState().items.length > 1) {
    toast.show('Diaporama démarré');
  } else {
    toast.show('Lecture');
  }
}

function handlePause(): void {
  if (!store.pause()) {
    toast.show('Aucun fichier chargé.');
    return;
  }
  toast.show('Pause');
}

function handleStop(): void {
  if (!store.stop()) {
    toast.show('Aucun fichier chargé.');
    return;
  }
  toast.show('Stop (retour au début)');
}

function handleNext(): void {
  if (!store.next()) {
    toast.show('Aucun fichier chargé.');
    return;
  }
}

function handlePrev(): void {
  if (!store.prev()) {
    toast.show('Aucun fichier chargé.');
    return;
  }
}

function dispatchVoiceCommand(command: VoiceCommand): void {
  switch (command.type) {
    case 'PLAY':
      handlePlay();
      break;
    case 'PAUSE':
      handlePause();
      break;
    case 'STOP':
      handleStop();
      break;
    case 'NEXT_PAGE':
      handleNext();
      break;
    case 'PREV_PAGE':
      handlePrev();
      break;
    default:
      break;
  }
}

const voiceController = new VoiceController({
  onCommand: dispatchVoiceCommand,
  onStateChange: updateMicButton,
  onTranscript: (transcript, recognized) => {
    voiceFeedback.textContent = recognized
      ? `Commande reconnue : « ${transcript} »`
      : `Commande entendue (ignorée) : « ${transcript} »`;
  },
  onToast: (message) => {
    toast.show(message);
  },
});

const mediaController = new MediaController({
  store,
  urlPool,
  videoElement: videoPlayer,
  imageElement: imageViewer,
  onPlaybackRejected: (message) => {
    toast.show(message);
  },
  onVideoAudioStateChange: (isPlayingAudibleVideo) => {
    if (isPlayingAudibleVideo) {
      voiceController.pauseForVideo();
    } else {
      voiceController.resumeAfterVideo();
    }
  },
});

const ambianceController = new AmbianceController({
  targetElement: document.body,
  onChange: (enabled, message) => {
    colorToggleBtn.textContent = enabled ? 'Ambiance : ON' : 'Ambiance : OFF';
    colorToggleBtn.setAttribute('aria-pressed', String(enabled));
    toast.show(message);
  },
});

// Chargement strictement manuel, focusable au clavier
loadBtn.addEventListener('click', () => {
  fileInput.click();
});

fileInput.addEventListener('change', (event) => {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  // Réinitialise toujours la valeur pour permettre de re-sélectionner le même fichier
  input.value = '';

  if (files.length === 0) {
    return;
  }

  // Validation AVANT toute modification ou révocation des médias actifs
  const { valid, rejected } = validateMediaFiles(files, { sortNaturally: true });
  if (valid.length === 0) {
    toast.show('Aucune photo ou vidéo valide sélectionnée. Médias actifs conservés.');
    return;
  }

  urlPool.revokeAll();
  store.loadItems(valid);

  const rejectedSuffix = rejected.length > 0 ? ` (${rejected.length} ignoré(s))` : '';
  toast.show(`${valid.length} fichier(s) chargé(s)${rejectedSuffix}`);

  if (store.getCurrentItem()?.kind === 'video') {
    handlePlay();
  }
});

micBtn.addEventListener('click', () => {
  voiceController.toggle();
});

prevBtn.addEventListener('click', handlePrev);
playBtn.addEventListener('click', handlePlay);
pauseBtn.addEventListener('click', handlePause);
stopBtn.addEventListener('click', handleStop);
nextBtn.addEventListener('click', handleNext);

colorToggleBtn.addEventListener('click', () => {
  ambianceController.toggle();
});

changeColorBtn.addEventListener('click', () => {
  ambianceController.applyNextColor();
});

// Raccourcis clavier de base
window.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement | null;
  const isInteractiveField =
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target?.isContentEditable === true;

  if (isInteractiveField) {
    return;
  }

  if (event.code === 'ArrowRight') {
    event.preventDefault();
    handleNext();
  } else if (event.code === 'ArrowLeft') {
    event.preventDefault();
    handlePrev();
  } else if (event.code === 'Escape') {
    handleStop();
  } else if (event.code === 'Space' && !(target instanceof HTMLButtonElement)) {
    event.preventDefault();
    if (store.getState().status === 'playing') {
      handlePause();
    } else {
      handlePlay();
    }
  }
});

// Nettoyage complet à la fermeture / rechargement
window.addEventListener('beforeunload', () => {
  mediaController.destroy();
  voiceController.destroy();
  ambianceController.destroy();
  toast.destroy();
});

updateUI(store.getState());
