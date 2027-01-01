import { extractChapters } from '../book/pagination';
import type { StorageEstimateInfo } from '../storage/albumRepository';
import type {
  Album,
  AlbumSummary,
  AppSettings,
  LocalVoiceCommandType,
  Page,
  ThemeId,
  VoiceEngineMode,
  VoiceListenMode,
  VoiceTemplate,
} from '../types';
import { clearChildren, createSvgIcon, el, formatBytes } from './dom';
import { THEME_LABELS } from './themeController';

const ICONS = {
  close: 'M6 18L18 6M6 6l12 12',
  plus: 'M12 5v14M5 12h14',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  rotateLeft: 'M3 10a9 9 0 109-9v3L8 0l4 4',
  rotateRight: 'M21 10a9 9 0 11-9-9v3l4-4-4 4',
  mic: 'M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z',
  play: 'M8 5v14l11-7z',
  stop: 'M6 6h12v12H6z',
  zip: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3',
  film: 'M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z',
} as const;

export type DrawerName = 'library' | 'toc' | 'editor' | 'settings' | null;

export interface DrawerCallbacks {
  onSelectAlbum: (albumId: string) => void;
  onCreateAlbum: (title: string) => void;
  onRenameAlbum: (albumId: string, title: string) => void;
  onDeleteAlbum: (albumId: string) => void;
  onLoadDemo: () => void;
  onImportZip: () => void;
  onExportZip: () => void;
  onExportVideo: () => void;
  onClearAllStorage: () => void;

  onSelectPageIndex: (index: number) => void;
  onAutoGroupExif: () => void;

  onSavePageEdit: (
    pageIndex: number,
    patch: Pick<Page, 'captionTitle' | 'caption' | 'chapter' | 'dateTaken' | 'location'> & {
      slideDurationMs?: number;
    },
  ) => void;
  onRotatePage: (pageIndex: number, delta: 90 | -90) => void;
  onSetCoverPage: (pageIndex: number) => void;
  onDeletePage: (pageIndex: number) => void;
  onRecordVoiceNote: (pageIndex: number) => void;
  onStopVoiceNoteRecording: () => void;
  onPlayVoiceNote: (page: Page) => void;
  onDeleteVoiceNote: (pageIndex: number) => void;

  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onPickBgMusic: () => void;
  onStopBgMusic: () => void;
  onEnrollVoiceTemplate: (commandType: LocalVoiceCommandType) => void;
  onDeleteVoiceTemplate: (templateId: string) => void;
  onClose: () => void;
}

const LOCAL_COMMAND_LABELS: Readonly<Record<LocalVoiceCommandType, string>> = {
  NEXT_PAGE: 'Page suivante',
  PREV_PAGE: 'Page précédente',
  PLAY: 'Lecture',
  PAUSE: 'Pause',
  STOP: 'Stop',
};

export class DrawersController {
  private readonly backdrop: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly callbacks: DrawerCallbacks;

  private activeDrawer: DrawerName = null;
  private editingPageIndex = 0;
  private isRecordingNote = false;
  private confirmingDeleteAlbumId: string | null = null;
  private confirmingDeletePage = false;
  private confirmingClearAll = false;
  private librarySearch = '';

  constructor(backdrop: HTMLElement, callbacks: DrawerCallbacks) {
    this.backdrop = backdrop;
    this.callbacks = callbacks;

    this.titleEl = el('h2', {
      className: 'font-serif text-lg font-semibold text-slate-50',
      text: '',
    });

    const closeBtn = el(
      'button',
      {
        className: 'control-btn p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer',
        ariaLabel: 'Fermer le panneau',
      },
      [createSvgIcon(ICONS.close, 'w-5 h-5')],
    );
    closeBtn.addEventListener('click', () => this.close());

    const header = el(
      'div',
      {
        className:
          'shrink-0 px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2',
      },
      [this.titleEl, closeBtn],
    );

    this.bodyEl = el('div', {
      className: 'flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-4',
    });

    this.panel = el(
      'div',
      {
        className:
          'glass-panel w-full max-w-md h-full flex flex-col border-l border-white/15 shadow-2xl',
        attrs: { role: 'dialog', 'aria-modal': 'true' },
      },
      [header, this.bodyEl],
    );

    clearChildren(this.backdrop);
    this.backdrop.appendChild(this.panel);

    this.backdrop.addEventListener('click', (event) => {
      if (event.target === this.backdrop) {
        this.close();
      }
    });
  }

  getActiveDrawer(): DrawerName {
    return this.activeDrawer;
  }

  isOpen(): boolean {
    return this.activeDrawer !== null;
  }

  close(): void {
    this.activeDrawer = null;
    this.confirmingDeleteAlbumId = null;
    this.confirmingDeletePage = false;
    this.confirmingClearAll = false;
    this.backdrop.classList.add('hidden');
    this.callbacks.onClose();
  }

  setRecordingNote(recording: boolean, context?: { album: Album; pageIndex: number }): void {
    this.isRecordingNote = recording;
    if (this.activeDrawer === 'editor' && context) {
      this.openEditor(context.album, context.pageIndex);
    }
  }

  openLibrary(
    albums: AlbumSummary[],
    activeAlbum: Album | null,
    estimate: StorageEstimateInfo,
    bgTrackName: string | null,
  ): void {
    this.activeDrawer = 'library';
    this.titleEl.textContent = 'Bibliothèque d’albums';
    this.backdrop.classList.remove('hidden');
    clearChildren(this.bodyEl);

    // Création d'un nouvel album
    const newTitleInput = el('input', {
      className:
        'flex-1 min-w-0 rounded-xl bg-slate-900/90 border border-white/15 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-400',
      attrs: { type: 'text', placeholder: 'Nom du nouvel album…', maxlength: '80' },
      ariaLabel: 'Nom du nouvel album',
    }) as HTMLInputElement;

    const createBtn = el(
      'button',
      {
        className:
          'control-btn bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold px-3 py-2 rounded-xl text-xs sm:text-sm flex items-center gap-1 cursor-pointer shrink-0',
      },
      [createSvgIcon(ICONS.plus, 'w-4 h-4'), el('span', { text: 'Créer' })],
    );
    createBtn.addEventListener('click', () => {
      const title = newTitleInput.value.trim() || 'Nouvel album';
      newTitleInput.value = '';
      this.callbacks.onCreateAlbum(title);
    });

    this.bodyEl.appendChild(el('div', { className: 'flex gap-2' }, [newTitleInput, createBtn]));

    // Actions rapides : Démo, Import ZIP, Export ZIP, Export vidéo
    const quickRow = el('div', { className: 'grid grid-cols-2 gap-2' }, [
      el(
        'button',
        {
          className:
            'control-btn bg-slate-800 hover:bg-slate-700 text-amber-200 border border-amber-300/25 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer',
          text: 'Album démo (5 pages)',
        },
        [],
      ),
      el(
        'button',
        {
          className:
            'control-btn bg-slate-800 hover:bg-slate-700 text-slate-100 border border-white/10 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer',
          text: 'Importer .zip',
        },
        [],
      ),
      el(
        'button',
        {
          className:
            'control-btn bg-slate-800 hover:bg-slate-700 text-slate-100 border border-white/10 px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40',
          disabled: !activeAlbum || activeAlbum.pages.length === 0,
        },
        [createSvgIcon(ICONS.zip, 'w-3.5 h-3.5'), el('span', { text: 'Exporter .zip' })],
      ),
      el(
        'button',
        {
          className:
            'control-btn bg-slate-800 hover:bg-slate-700 text-slate-100 border border-white/10 px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40',
          disabled: !activeAlbum || activeAlbum.pages.length === 0,
        },
        [createSvgIcon(ICONS.film, 'w-3.5 h-3.5'), el('span', { text: 'Exporter vidéo' })],
      ),
    ]);
    quickRow.children[0]?.addEventListener('click', () => this.callbacks.onLoadDemo());
    quickRow.children[1]?.addEventListener('click', () => this.callbacks.onImportZip());
    quickRow.children[2]?.addEventListener('click', () => this.callbacks.onExportZip());
    quickRow.children[3]?.addEventListener('click', () => this.callbacks.onExportVideo());
    this.bodyEl.appendChild(quickRow);

    // Recherche par titre
    const searchInput = el('input', {
      className:
        'w-full rounded-xl bg-slate-900/90 border border-white/15 px-3 py-2 text-xs sm:text-sm text-slate-100 placeholder:text-slate-400',
      attrs: {
        type: 'search',
        placeholder: 'Rechercher un album…',
        value: this.librarySearch,
      },
      ariaLabel: 'Rechercher un album par titre',
    }) as HTMLInputElement;
    this.bodyEl.appendChild(searchInput);

    const listContainer = el('div', { className: 'space-y-2' });
    this.bodyEl.appendChild(listContainer);

    const renderList = () => {
      clearChildren(listContainer);
      const q = this.librarySearch.trim().toLowerCase();
      const filtered = q ? albums.filter((a) => a.title.toLowerCase().includes(q)) : albums;

      if (filtered.length === 0) {
        listContainer.appendChild(
          el('p', {
            className: 'text-xs text-slate-400 py-4 text-center',
            text: q ? 'Aucun album ne correspond à cette recherche.' : 'Aucun album enregistré.',
          }),
        );
        return;
      }

      for (const summary of filtered) {
        const isCurrent = activeAlbum?.id === summary.id;
        const lastDate = new Date(summary.updatedAt).toLocaleDateString('fr-FR', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });

        const openBtn = el(
          'button',
          {
            className: 'flex-1 min-w-0 text-left cursor-pointer',
            ariaLabel: `Ouvrir l’album ${summary.title}`,
          },
          [
            el('div', { className: 'flex items-center gap-2' }, [
              el('span', {
                className: 'font-serif text-sm font-semibold text-slate-50 truncate',
                text: summary.title,
              }),
              isCurrent
                ? el('span', {
                    className:
                      'text-xs px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 shrink-0',
                    text: 'Actif',
                  })
                : null,
            ]),
            el('p', {
              className: 'text-xs text-slate-400 mt-0.5',
              text: `${summary.pageCount} page${summary.pageCount > 1 ? 's' : ''} · ${lastDate}`,
            }),
          ],
        );
        openBtn.addEventListener('click', () => this.callbacks.onSelectAlbum(summary.id));

        const delBtn = el(
          'button',
          {
            className: `control-btn px-2 py-1.5 rounded-lg text-xs cursor-pointer shrink-0 ${this.confirmingDeleteAlbumId === summary.id ? 'bg-rose-700 text-white font-semibold' : 'text-slate-400 hover:text-rose-300 hover:bg-rose-500/10'}`,
            ariaLabel:
              this.confirmingDeleteAlbumId === summary.id
                ? `Confirmer la suppression de ${summary.title}`
                : `Supprimer l’album ${summary.title}`,
          },
          this.confirmingDeleteAlbumId === summary.id
            ? [el('span', { text: 'Confirmer ?' })]
            : [createSvgIcon(ICONS.trash, 'w-4 h-4')],
        );
        delBtn.addEventListener('click', () => {
          if (this.confirmingDeleteAlbumId === summary.id) {
            this.confirmingDeleteAlbumId = null;
            this.callbacks.onDeleteAlbum(summary.id);
          } else {
            this.confirmingDeleteAlbumId = summary.id;
            renderList();
          }
        });

        const row = el(
          'div',
          {
            className: `rounded-xl p-3 border flex items-center gap-2 ${isCurrent ? 'border-amber-400/50 bg-slate-800/90' : 'border-white/10 bg-slate-900/70'}`,
          },
          [openBtn, delBtn],
        );
        listContainer.appendChild(row);
      }
    };

    searchInput.addEventListener('input', () => {
      this.librarySearch = searchInput.value;
      renderList();
    });
    renderList();

    // Renommer l'album actif
    if (activeAlbum) {
      const renameInput = el('input', {
        className:
          'flex-1 min-w-0 rounded-xl bg-slate-900/90 border border-white/15 px-3 py-1.5 text-xs sm:text-sm text-slate-100',
        attrs: { type: 'text', value: activeAlbum.title, maxlength: '80' },
        ariaLabel: 'Renommer l’album actif',
      }) as HTMLInputElement;
      const renameBtn = el('button', {
        className:
          'control-btn bg-slate-700 hover:bg-slate-600 text-slate-100 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer',
        text: 'Renommer',
      });
      renameBtn.addEventListener('click', () => {
        const nextTitle = renameInput.value.trim();
        if (nextTitle) this.callbacks.onRenameAlbum(activeAlbum.id, nextTitle);
      });

      this.bodyEl.appendChild(
        el('div', { className: 'pt-2 border-t border-white/10 space-y-2' }, [
          el('p', {
            className: 'text-xs font-semibold text-slate-300',
            text: 'Album actif',
          }),
          el('div', { className: 'flex gap-2' }, [renameInput, renameBtn]),
        ]),
      );
    }

    // Espace utilisé + vider stockage
    const usageText =
      estimate.usageBytes !== undefined
        ? `${formatBytes(estimate.usageBytes)}${estimate.quotaBytes ? ` / ${formatBytes(estimate.quotaBytes)}` : ''}`
        : 'Estimation indisponible';

    const clearBtn = el('button', {
      className: `control-btn px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${this.confirmingClearAll ? 'bg-rose-700 text-white' : 'bg-slate-800 hover:bg-rose-700/80 text-slate-200'}`,
      text: this.confirmingClearAll
        ? 'Confirmer la suppression totale ?'
        : 'Vider le stockage local',
    });
    clearBtn.addEventListener('click', () => {
      if (this.confirmingClearAll) {
        this.confirmingClearAll = false;
        this.callbacks.onClearAllStorage();
      } else {
        this.confirmingClearAll = true;
        this.openLibrary(albums, activeAlbum, estimate, bgTrackName);
      }
    });

    this.bodyEl.appendChild(
      el('div', { className: 'pt-2 border-t border-white/10 space-y-2 text-xs text-slate-400' }, [
        el('p', { text: `Espace local utilisé : ${usageText}` }),
        bgTrackName ? el('p', { text: `Musique de fond active : ${bgTrackName}` }) : null,
        clearBtn,
      ]),
    );
  }

  openToc(album: Album | null): void {
    this.activeDrawer = 'toc';
    this.titleEl.textContent = 'Sommaire & Chapitres';
    this.backdrop.classList.remove('hidden');
    clearChildren(this.bodyEl);

    if (!album || album.pages.length === 0) {
      this.bodyEl.appendChild(
        el('p', { className: 'text-sm text-slate-400', text: 'Aucune page dans cet album.' }),
      );
      return;
    }

    const exifBtn = el('button', {
      className:
        'control-btn w-full bg-slate-800 hover:bg-slate-700 text-amber-200 border border-amber-300/25 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer',
      text: 'Grouper automatiquement par date (EXIF)',
    });
    exifBtn.addEventListener('click', () => this.callbacks.onAutoGroupExif());
    this.bodyEl.appendChild(exifBtn);

    const chapters = extractChapters(album.pages);
    const list = el('div', { className: 'space-y-2' });

    for (const ch of chapters) {
      const btn = el(
        'button',
        {
          className:
            'control-btn w-full rounded-xl p-3 border border-white/10 bg-slate-900/70 hover:bg-slate-800 text-left flex items-center justify-between gap-2 cursor-pointer',
        },
        [
          el('div', { className: 'min-w-0' }, [
            el('p', {
              className: 'font-serif text-sm font-semibold text-slate-50 truncate',
              text: ch.title,
            }),
            el('p', {
              className: 'text-xs text-slate-400',
              text: `Début page ${ch.startIndex + 1}`,
            }),
          ]),
          el('span', {
            className: 'text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-amber-300 shrink-0',
            text: `${ch.pageCount} p.`,
          }),
        ],
      );
      btn.addEventListener('click', () => {
        this.callbacks.onSelectPageIndex(ch.startIndex);
        this.close();
      });
      list.appendChild(btn);
    }

    this.bodyEl.appendChild(list);
  }

  openEditor(album: Album, pageIndex: number): void {
    const page = album.pages[pageIndex];
    if (!page) return;

    this.activeDrawer = 'editor';
    this.editingPageIndex = pageIndex;
    this.titleEl.textContent = `Éditer la page ${pageIndex + 1} / ${album.pages.length}`;
    this.backdrop.classList.remove('hidden');
    clearChildren(this.bodyEl);

    const makeField = (label: string, input: HTMLInputElement | HTMLTextAreaElement): HTMLElement =>
      el('label', { className: 'block space-y-1 text-xs font-medium text-slate-300' }, [
        el('span', { text: label }),
        input,
      ]);

    const inputCls =
      'w-full rounded-xl bg-slate-900/90 border border-white/15 px-3 py-2 text-sm text-slate-100';

    const titleInput = el('input', {
      className: inputCls,
      attrs: { type: 'text', value: page.captionTitle ?? '', placeholder: page.asset.fileName },
    }) as HTMLInputElement;

    const captionInput = el('textarea', {
      className: `${inputCls} min-h-[72px] resize-y`,
      attrs: { placeholder: 'Ajoutez une légende ou un souvenir…' },
    }) as HTMLTextAreaElement;
    captionInput.value = page.caption ?? '';

    const chapterInput = el('input', {
      className: inputCls,
      attrs: { type: 'text', value: page.chapter ?? '', placeholder: 'Ex. Montagnes & Lacs' },
    }) as HTMLInputElement;

    const dateInput = el('input', {
      className: inputCls,
      attrs: { type: 'text', value: page.dateTaken ?? '', placeholder: 'Ex. 14 juillet 2025' },
    }) as HTMLInputElement;

    const locationInput = el('input', {
      className: inputCls,
      attrs: { type: 'text', value: page.location ?? '', placeholder: 'Ex. Alpes du Nord' },
    }) as HTMLInputElement;

    const durationInput = el('input', {
      className: inputCls,
      attrs: {
        type: 'number',
        min: '2',
        max: '30',
        step: '1',
        value: page.slideDurationMs ? String(Math.round(page.slideDurationMs / 1000)) : '',
        placeholder: `Défaut (${Math.round(album.defaultSlideDurationMs / 1000)} s)`,
      },
    }) as HTMLInputElement;

    const saveBtn = el('button', {
      className:
        'control-btn w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold py-2.5 rounded-xl text-sm cursor-pointer',
      text: 'Enregistrer les modifications',
    });
    saveBtn.addEventListener('click', () => {
      const durVal = Number.parseInt(durationInput.value, 10);
      this.callbacks.onSavePageEdit(this.editingPageIndex, {
        captionTitle: titleInput.value.trim() || undefined,
        caption: captionInput.value.trim() || undefined,
        chapter: chapterInput.value.trim() || undefined,
        dateTaken: dateInput.value.trim() || undefined,
        location: locationInput.value.trim() || undefined,
        slideDurationMs:
          Number.isFinite(durVal) && durVal >= 2 && durVal <= 30 ? durVal * 1000 : undefined,
      });
    });

    this.bodyEl.appendChild(makeField('Titre', titleInput));
    this.bodyEl.appendChild(makeField('Légende', captionInput));
    this.bodyEl.appendChild(makeField('Chapitre', chapterInput));
    this.bodyEl.appendChild(
      el('div', { className: 'grid grid-cols-2 gap-2' }, [
        makeField('Date', dateInput),
        makeField('Lieu', locationInput),
      ]),
    );
    if (page.asset.kind === 'image') {
      this.bodyEl.appendChild(makeField('Durée diaporama (secondes)', durationInput));
    }
    this.bodyEl.appendChild(saveBtn);

    // Rotation & couverture
    const rotLeftBtn = el(
      'button',
      {
        className:
          'control-btn bg-slate-800 hover:bg-slate-700 text-slate-100 px-3 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer',
      },
      [createSvgIcon(ICONS.rotateLeft, 'w-3.5 h-3.5'), el('span', { text: 'Rotation -90°' })],
    );
    rotLeftBtn.addEventListener('click', () => this.callbacks.onRotatePage(pageIndex, -90));

    const rotRightBtn = el(
      'button',
      {
        className:
          'control-btn bg-slate-800 hover:bg-slate-700 text-slate-100 px-3 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer',
      },
      [createSvgIcon(ICONS.rotateRight, 'w-3.5 h-3.5'), el('span', { text: 'Rotation +90°' })],
    );
    rotRightBtn.addEventListener('click', () => this.callbacks.onRotatePage(pageIndex, 90));

    const coverBtn = el('button', {
      className:
        'control-btn w-full bg-slate-800 hover:bg-slate-700 text-slate-100 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer',
      text:
        album.coverPageId === page.id
          ? 'Page définie comme couverture'
          : 'Définir comme couverture (déplacer en page 1)',
    });
    coverBtn.addEventListener('click', () => this.callbacks.onSetCoverPage(pageIndex));

    this.bodyEl.appendChild(
      el('div', { className: 'pt-3 border-t border-white/10 space-y-2' }, [
        el('div', { className: 'grid grid-cols-2 gap-2' }, [rotLeftBtn, rotRightBtn]),
        coverBtn,
      ]),
    );

    // Note vocale personnelle de la page (Phase 3)
    const noteSection = el('div', { className: 'pt-3 border-t border-white/10 space-y-2' }, [
      el('p', {
        className: 'text-xs font-semibold text-slate-200',
        text: 'Commentaire vocal de la page',
      }),
    ]);

    const noteButtons = el('div', { className: 'flex flex-wrap gap-2' });
    if (this.isRecordingNote) {
      const stopRecBtn = el(
        'button',
        {
          className:
            'control-btn bg-rose-700 hover:bg-rose-600 text-white px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer',
        },
        [
          createSvgIcon(ICONS.stop, 'w-3.5 h-3.5', true),
          el('span', { text: 'Arrêter l’enregistrement' }),
        ],
      );
      stopRecBtn.addEventListener('click', () => this.callbacks.onStopVoiceNoteRecording());
      noteButtons.appendChild(stopRecBtn);
    } else {
      const recBtn = el(
        'button',
        {
          className:
            'control-btn bg-emerald-700 hover:bg-emerald-600 text-white px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer',
        },
        [
          createSvgIcon(ICONS.mic, 'w-3.5 h-3.5'),
          el('span', { text: page.voiceNoteKey ? 'Réenregistrer' : 'Enregistrer une note' }),
        ],
      );
      recBtn.addEventListener('click', () => this.callbacks.onRecordVoiceNote(pageIndex));
      noteButtons.appendChild(recBtn);
    }

    if (page.voiceNoteKey) {
      const playNoteBtn = el(
        'button',
        {
          className:
            'control-btn bg-slate-800 hover:bg-slate-700 text-amber-200 px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer',
        },
        [createSvgIcon(ICONS.play, 'w-3.5 h-3.5', true), el('span', { text: 'Écouter' })],
      );
      playNoteBtn.addEventListener('click', () => this.callbacks.onPlayVoiceNote(page));

      const delNoteBtn = el('button', {
        className:
          'control-btn bg-slate-800 hover:bg-rose-700/80 text-slate-200 px-3 py-2 rounded-xl text-xs cursor-pointer',
        text: 'Supprimer la note',
      });
      delNoteBtn.addEventListener('click', () => this.callbacks.onDeleteVoiceNote(pageIndex));

      noteButtons.appendChild(playNoteBtn);
      noteButtons.appendChild(delNoteBtn);
    }

    noteSection.appendChild(noteButtons);
    this.bodyEl.appendChild(noteSection);

    // Métadonnées EXIF si disponibles
    if (page.exif?.camera || page.exif?.locationLabel) {
      this.bodyEl.appendChild(
        el('div', { className: 'pt-3 border-t border-white/10 text-xs text-slate-400 space-y-1' }, [
          el('p', { className: 'font-semibold text-slate-300', text: 'Métadonnées EXIF' }),
          page.exif.camera ? el('p', { text: `Appareil : ${page.exif.camera}` }) : null,
          page.exif.locationLabel ? el('p', { text: `GPS : ${page.exif.locationLabel}` }) : null,
        ]),
      );
    }

    // Suppression de la page
    const deletePageBtn = el('button', {
      className: `control-btn w-full py-2 rounded-xl text-xs font-medium cursor-pointer ${this.confirmingDeletePage ? 'bg-rose-700 text-white' : 'bg-slate-800 hover:bg-rose-700/80 text-rose-300'}`,
      text: this.confirmingDeletePage
        ? 'Confirmer le retrait de cette page ?'
        : 'Retirer cette page de l’album',
    });
    deletePageBtn.addEventListener('click', () => {
      if (this.confirmingDeletePage) {
        this.confirmingDeletePage = false;
        this.callbacks.onDeletePage(pageIndex);
      } else {
        this.confirmingDeletePage = true;
        this.openEditor(album, pageIndex);
      }
    });
    this.bodyEl.appendChild(
      el('div', { className: 'pt-3 border-t border-white/10' }, [deletePageBtn]),
    );
  }

  openSettings(
    settings: AppSettings,
    voiceTemplates: VoiceTemplate[],
    bgTrackName: string | null,
    enrollingCommand: LocalVoiceCommandType | null = null,
  ): void {
    this.activeDrawer = 'settings';
    this.titleEl.textContent = 'Réglages, Voix & Audio';
    this.backdrop.classList.remove('hidden');
    clearChildren(this.bodyEl);

    const selectCls =
      'w-full rounded-xl bg-slate-900/90 border border-white/15 px-3 py-2 text-sm text-slate-100';

    // Thème
    const themeSelect = el('select', { className: selectCls, ariaLabel: 'Thème de lecture' });
    (['cinema-dark', 'paper-sepia', 'light', 'adaptive'] as ThemeId[]).forEach((id) => {
      const opt = el('option', { text: THEME_LABELS[id], attrs: { value: id } });
      if (id === settings.theme) opt.selected = true;
      themeSelect.appendChild(opt);
    });
    themeSelect.addEventListener('change', () => {
      this.callbacks.onUpdateSettings({ theme: themeSelect.value as ThemeId });
    });

    // Durée diaporama
    const slideRange = el('input', {
      className: 'w-full accent-amber-400 cursor-pointer',
      ariaLabel: 'Durée par photo en secondes',
      attrs: {
        type: 'range',
        min: '2',
        max: '15',
        step: '1',
        value: String(Math.round(settings.slideDurationMs / 1000)),
      },
    }) as HTMLInputElement;
    const slideVal = el('span', {
      className: 'font-mono text-xs text-amber-300',
      text: `${Math.round(settings.slideDurationMs / 1000)} s`,
    });
    slideRange.addEventListener('input', () => {
      const sec = Number.parseInt(slideRange.value, 10);
      slideVal.textContent = `${sec} s`;
      this.callbacks.onUpdateSettings({ slideDurationMs: sec * 1000 });
    });

    // Durée transition page tournée
    const formatTurnDuration = (ms: number): string =>
      ms <= 0 ? 'Instantanée' : `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
    const turnRange = el('input', {
      className: 'w-full accent-amber-400 cursor-pointer',
      ariaLabel: 'Durée de la transition page tournée en millisecondes',
      attrs: {
        type: 'range',
        min: '0',
        max: '2500',
        step: '100',
        value: String(settings.pageTurnDurationMs),
      },
    }) as HTMLInputElement;
    const turnVal = el('span', {
      className: 'font-mono text-xs text-amber-300',
      text: formatTurnDuration(settings.pageTurnDurationMs),
    });
    turnRange.addEventListener('input', () => {
      const ms = Number.parseInt(turnRange.value, 10);
      turnVal.textContent = formatTurnDuration(ms);
      this.callbacks.onUpdateSettings({ pageTurnDurationMs: ms });
    });

    const makeToggle = (label: string, checked: boolean, onChange: (v: boolean) => void) => {
      const input = el('input', {
        className: 'accent-amber-400 w-4 h-4 cursor-pointer',
        attrs: { type: 'checkbox' },
      }) as HTMLInputElement;
      input.checked = checked;
      input.addEventListener('change', () => onChange(input.checked));
      return el(
        'label',
        {
          className:
            'flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer',
        },
        [el('span', { text: label }), input],
      );
    };

    this.bodyEl.appendChild(
      el('div', { className: 'space-y-3' }, [
        el('p', {
          className: 'text-xs font-semibold uppercase tracking-wide text-amber-300',
          text: 'Lecture & Apparence',
        }),
        el('label', { className: 'block space-y-1 text-xs text-slate-300' }, [
          el('span', { text: 'Thème de lecture' }),
          themeSelect,
        ]),
        el('div', { className: 'space-y-1' }, [
          el('div', { className: 'flex justify-between text-xs text-slate-300' }, [
            el('span', { text: 'Durée diaporama (photos)' }),
            slideVal,
          ]),
          slideRange,
        ]),
        el('div', { className: 'space-y-1' }, [
          el('div', { className: 'flex justify-between text-xs text-slate-300' }, [
            el('span', { text: 'Durée transition page tournée' }),
            turnVal,
          ]),
          turnRange,
        ]),
        makeToggle('Couverture seule en vue double page', settings.coverIsolated, (v) =>
          this.callbacks.onUpdateSettings({ coverIsolated: v }),
        ),
        makeToggle('Bruitage discret de page tournée', settings.pageTurnSound, (v) =>
          this.callbacks.onUpdateSettings({ pageTurnSound: v }),
        ),
        makeToggle('Lire automatiquement les légendes (TTS)', settings.ttsAutoRead, (v) =>
          this.callbacks.onUpdateSettings({ ttsAutoRead: v }),
        ),
      ]),
    );

    // Musique de fond
    const musicVol = el('input', {
      className: 'w-full accent-amber-400 cursor-pointer',
      ariaLabel: 'Volume de la musique de fond',
      attrs: {
        type: 'range',
        min: '0',
        max: '1',
        step: '0.05',
        value: String(settings.bgMusicVolume),
      },
    }) as HTMLInputElement;
    musicVol.addEventListener('input', () => {
      this.callbacks.onUpdateSettings({ bgMusicVolume: Number.parseFloat(musicVol.value) });
    });

    const pickMusicBtn = el('button', {
      className:
        'control-btn bg-slate-800 hover:bg-slate-700 text-slate-100 px-3 py-1.5 rounded-xl text-xs cursor-pointer',
      text: 'Choisir une musique',
    });
    pickMusicBtn.addEventListener('click', () => this.callbacks.onPickBgMusic());

    const stopMusicBtn = el('button', {
      className:
        'control-btn bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded-xl text-xs cursor-pointer',
      text: 'Arrêter',
    });
    stopMusicBtn.addEventListener('click', () => this.callbacks.onStopBgMusic());

    this.bodyEl.appendChild(
      el('div', { className: 'pt-3 border-t border-white/10 space-y-2.5' }, [
        el('p', {
          className: 'text-xs font-semibold uppercase tracking-wide text-amber-300',
          text: 'Musique de fond (ducking auto)',
        }),
        bgTrackName
          ? el('p', {
              className: 'text-xs text-slate-300 truncate',
              text: `Piste : ${bgTrackName}`,
            })
          : el('p', { className: 'text-xs text-slate-400', text: 'Aucune musique sélectionnée.' }),
        el('div', { className: 'flex gap-2' }, [pickMusicBtn, stopMusicBtn]),
        musicVol,
      ]),
    );

    // Voix & moteur hors-ligne
    const engineSelect = el('select', {
      className: selectCls,
      ariaLabel: 'Moteur de reconnaissance vocale',
    });
    const engines: Array<[VoiceEngineMode, string]> = [
      ['auto', 'Automatique (Web Speech, repli local)'],
      ['web-speech', 'Web Speech API (Chrome/Edge, en ligne)'],
      ['local-offline', 'Local hors-ligne (gabarits vocaux DTW)'],
    ];
    for (const [val, label] of engines) {
      const opt = el('option', { text: label, attrs: { value: val } });
      if (val === settings.voiceEngine) opt.selected = true;
      engineSelect.appendChild(opt);
    }
    engineSelect.addEventListener('change', () => {
      this.callbacks.onUpdateSettings({ voiceEngine: engineSelect.value as VoiceEngineMode });
    });

    const listenSelect = el('select', { className: selectCls, ariaLabel: 'Mode d’écoute micro' });
    const listenModes: Array<[VoiceListenMode, string]> = [
      ['continuous', 'Écoute continue'],
      ['push-to-talk', 'Push-to-Talk (maintenir V ou le bouton)'],
    ];
    for (const [val, label] of listenModes) {
      const opt = el('option', { text: label, attrs: { value: val } });
      if (val === settings.voiceListenMode) opt.selected = true;
      listenSelect.appendChild(opt);
    }
    listenSelect.addEventListener('change', () => {
      this.callbacks.onUpdateSettings({ voiceListenMode: listenSelect.value as VoiceListenMode });
    });

    const wakeWordInput = el('input', {
      className: selectCls,
      attrs: { type: 'text', value: settings.wakeWord, placeholder: 'livre' },
      ariaLabel: 'Mot-clé d’éveil',
    }) as HTMLInputElement;
    wakeWordInput.addEventListener('change', () => {
      this.callbacks.onUpdateSettings({ wakeWord: wakeWordInput.value.trim() || 'livre' });
    });

    this.bodyEl.appendChild(
      el('div', { className: 'pt-3 border-t border-white/10 space-y-3' }, [
        el('p', {
          className: 'text-xs font-semibold uppercase tracking-wide text-amber-300',
          text: 'Commande vocale',
        }),
        el('label', { className: 'block space-y-1 text-xs text-slate-300' }, [
          el('span', { text: 'Moteur vocal' }),
          engineSelect,
        ]),
        el('label', { className: 'block space-y-1 text-xs text-slate-300' }, [
          el('span', { text: 'Mode d’écoute' }),
          listenSelect,
        ]),
        makeToggle(
          'Auto-pause du micro pendant les vidéos sonores',
          settings.autoPauseMicOnVideo,
          (v) => this.callbacks.onUpdateSettings({ autoPauseMicOnVideo: v }),
        ),
        makeToggle('Exiger un mot-clé d’éveil', settings.wakeWordEnabled, (v) =>
          this.callbacks.onUpdateSettings({ wakeWordEnabled: v }),
        ),
        settings.wakeWordEnabled
          ? el('label', { className: 'block space-y-1 text-xs text-slate-300' }, [
              el('span', { text: 'Mot-clé d’éveil (ex. « livre page suivante »)' }),
              wakeWordInput,
            ])
          : null,
      ]),
    );

    // Enrôlement de gabarits vocaux 100 % hors-ligne (DTW/VAD)
    const enrollSection = el('div', { className: 'pt-3 border-t border-white/10 space-y-2' }, [
      el('p', {
        className: 'text-xs font-semibold uppercase tracking-wide text-amber-300',
        text: 'Voix locale hors-ligne (enrôlement)',
      }),
      el('p', {
        className: 'text-xs text-slate-400 leading-relaxed',
        text: 'Enregistrez vos propres commandes (1,2 s chacune) pour un pilotage 100 % local sans serveur sur tous les navigateurs (Firefox, Safari, Chrome, Edge).',
      }),
    ]);

    (['NEXT_PAGE', 'PREV_PAGE', 'PLAY', 'PAUSE', 'STOP'] as LocalVoiceCommandType[]).forEach(
      (cmd) => {
        const count = voiceTemplates.filter((t) => t.commandType === cmd).length;
        const latest = voiceTemplates.find((t) => t.commandType === cmd);
        const isEnrolling = enrollingCommand === cmd;

        const enrollBtn = el('button', {
          className: `control-btn px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${isEnrolling ? 'bg-rose-700 text-white' : 'bg-slate-800 hover:bg-slate-700 text-amber-200'}`,
          text: isEnrolling ? 'Parlez…' : 'Enregistrer',
          disabled: enrollingCommand !== null,
        });
        enrollBtn.addEventListener('click', () => this.callbacks.onEnrollVoiceTemplate(cmd));

        const delBtn = latest
          ? el(
              'button',
              {
                className:
                  'control-btn p-1 rounded-lg text-slate-400 hover:text-rose-300 cursor-pointer',
                ariaLabel: `Supprimer le gabarit vocal ${LOCAL_COMMAND_LABELS[cmd]}`,
              },
              [createSvgIcon(ICONS.trash, 'w-3.5 h-3.5')],
            )
          : null;
        delBtn?.addEventListener('click', () => this.callbacks.onDeleteVoiceTemplate(latest!.id));

        enrollSection.appendChild(
          el(
            'div',
            {
              className:
                'flex items-center justify-between gap-2 rounded-lg bg-slate-900/70 border border-white/10 px-2.5 py-1.5 text-xs',
            },
            [
              el('span', { className: 'text-slate-200', text: LOCAL_COMMAND_LABELS[cmd] }),
              el('div', { className: 'flex items-center gap-1.5' }, [
                el('span', {
                  className: 'font-mono text-slate-400',
                  text: count > 0 ? `${count} gabarit${count > 1 ? 's' : ''}` : '—',
                }),
                enrollBtn,
                delBtn,
              ]),
            ],
          ),
        );
      },
    );

    this.bodyEl.appendChild(enrollSection);
  }
}
