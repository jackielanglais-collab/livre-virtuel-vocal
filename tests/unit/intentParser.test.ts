import { describe, expect, it } from 'vitest';

import { parseVoiceCommand } from '../../src/voice/intentParser';
import { normalizeTranscript } from '../../src/voice/normalize';

describe('normalizeTranscript', () => {
  it('normalise casse, accents, ponctuation et espaces multiples', () => {
    expect(normalizeTranscript('  « Page   précédente ! »  ')).toBe('page precedente');
    expect(normalizeTranscript("Arrête, s'il te plaît.")).toBe('arrete s il te plait');
  });
});

describe('parseVoiceCommand', () => {
  it('reconnaît les commandes de lecture, pause, stop et navigation', () => {
    expect(parseVoiceCommand('Lecture')).toEqual({ type: 'PLAY' });
    expect(parseVoiceCommand('Lire la vidéo')).toEqual({ type: 'PLAY' });
    expect(parseVoiceCommand('Démarrer')).toEqual({ type: 'PLAY' });
    expect(parseVoiceCommand('Démarre !')).toEqual({ type: 'PLAY' });
    expect(parseVoiceCommand('play')).toEqual({ type: 'PLAY' });

    expect(parseVoiceCommand('Pause')).toEqual({ type: 'PAUSE' });
    expect(parseVoiceCommand('mets en pause')).toEqual({ type: 'PAUSE' });
    expect(parseVoiceCommand('mettre en pause')).toEqual({ type: 'PAUSE' });

    expect(parseVoiceCommand('Stop')).toEqual({ type: 'STOP' });
    expect(parseVoiceCommand('Arrête')).toEqual({ type: 'STOP' });
    expect(parseVoiceCommand('arrêter')).toEqual({ type: 'STOP' });
    expect(parseVoiceCommand('arrêt')).toEqual({ type: 'STOP' });

    expect(parseVoiceCommand('Page suivante')).toEqual({ type: 'NEXT_PAGE' });
    expect(parseVoiceCommand('suivante')).toEqual({ type: 'NEXT_PAGE' });
    expect(parseVoiceCommand('suivant')).toEqual({ type: 'NEXT_PAGE' });
    expect(parseVoiceCommand('tourner la page')).toEqual({ type: 'NEXT_PAGE' });
    expect(parseVoiceCommand('avance')).toEqual({ type: 'NEXT_PAGE' });

    expect(parseVoiceCommand('Page précédente')).toEqual({ type: 'PREV_PAGE' });
    expect(parseVoiceCommand('précédente')).toEqual({ type: 'PREV_PAGE' });
    expect(parseVoiceCommand('precedent')).toEqual({ type: 'PREV_PAGE' });
    expect(parseVoiceCommand('recule')).toEqual({ type: 'PREV_PAGE' });
  });

  it('reconnaît les commandes de livre virtuel (numéros, début/fin, chapitres, affichage, audio, narration)', () => {
    expect(parseVoiceCommand('début')).toEqual({ type: 'FIRST_PAGE' });
    expect(parseVoiceCommand('couverture')).toEqual({ type: 'FIRST_PAGE' });
    expect(parseVoiceCommand('dernière page')).toEqual({ type: 'LAST_PAGE' });
    expect(parseVoiceCommand('page 12')).toEqual({ type: 'GO_TO_PAGE', pageNumber: 12 });
    expect(parseVoiceCommand('va à la page vingt et un')).toEqual({
      type: 'GO_TO_PAGE',
      pageNumber: 21,
    });
    expect(parseVoiceCommand('chapitre suivant')).toEqual({ type: 'NEXT_CHAPTER' });
    expect(parseVoiceCommand('sommaire')).toEqual({ type: 'OPEN_TOC' });
    expect(parseVoiceCommand('lis la légende')).toEqual({ type: 'READ_CAPTION' });
    expect(parseVoiceCommand('plein écran')).toEqual({ type: 'ENTER_FULLSCREEN' });
    expect(parseVoiceCommand('quitter le plein écran')).toEqual({ type: 'EXIT_FULLSCREEN' });
    expect(parseVoiceCommand('double page')).toEqual({ type: 'SET_LAYOUT', mode: 'spread' });
    expect(parseVoiceCommand('page simple')).toEqual({ type: 'SET_LAYOUT', mode: 'single' });
    expect(parseVoiceCommand('couper le son')).toEqual({ type: 'MUTE' });
    expect(parseVoiceCommand('muet')).toEqual({ type: 'MUTE' });
    expect(parseVoiceCommand('remettre le son')).toEqual({ type: 'UNMUTE' });
    expect(parseVoiceCommand('son')).toEqual({ type: 'UNMUTE' });
  });

  it('applique le mot-clé d’éveil optionnel', () => {
    expect(parseVoiceCommand('page suivante', { wakeWord: 'livre' })).toBeNull();
    expect(parseVoiceCommand('livre', { wakeWord: 'livre' })).toBeNull();
    expect(parseVoiceCommand('Livre, page suivante !', { wakeWord: 'livre' })).toEqual({
      type: 'NEXT_PAGE',
    });
    expect(parseVoiceCommand('livre va à la page douze', { wakeWord: 'livre' })).toEqual({
      type: 'GO_TO_PAGE',
      pageNumber: 12,
    });
  });

  it('évite les faux positifs sur sous-chaînes (propose, repose, suppose, délire, élire, relire, chargement)', () => {
    const falsePositives = [
      'je propose de continuer',
      'il se repose un peu',
      'je suppose que oui',
      'quel délire ce film',
      'ils vont élire un représentant',
      'je vais relire ce chapitre',
      'chargement des fichiers',
      'charger un album',
      'à son tour',
      'page de garde',
      '   ',
    ];

    for (const phrase of falsePositives) {
      expect(parseVoiceCommand(phrase), phrase).toBeNull();
    }
  });

  it('respecte la priorité spécifique avant générique', () => {
    expect(parseVoiceCommand('arrête la lecture')).toEqual({ type: 'STOP' });
    expect(parseVoiceCommand('mets en pause la lecture')).toEqual({ type: 'PAUSE' });
    expect(parseVoiceCommand('lecture page suivante')).toEqual({ type: 'NEXT_PAGE' });
    expect(parseVoiceCommand('quitter plein écran')).toEqual({ type: 'EXIT_FULLSCREEN' });
  });
});
