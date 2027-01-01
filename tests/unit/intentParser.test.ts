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

    expect(parseVoiceCommand('Page précédente')).toEqual({ type: 'PREV_PAGE' });
    expect(parseVoiceCommand('précédente')).toEqual({ type: 'PREV_PAGE' });
    expect(parseVoiceCommand('precedent')).toEqual({ type: 'PREV_PAGE' });
  });

  it('évite les faux positifs sur sous-chaînes (propose, repose, suppose, délire, élire, relire)', () => {
    const falsePositives = [
      'je propose de continuer',
      'il se repose un peu',
      'je suppose que oui',
      'quel délire ce film',
      'ils vont élire un représentant',
      'je vais relire ce chapitre',
      'chargement des fichiers',
      'charger un album',
      '   ',
    ];

    for (const phrase of falsePositives) {
      expect(parseVoiceCommand(phrase), phrase).toBeNull();
    }
  });

  it('respecte la priorité STOP > PAUSE > NAVIGATION > PLAY', () => {
    expect(parseVoiceCommand('arrête la lecture')).toEqual({ type: 'STOP' });
    expect(parseVoiceCommand('mets en pause la lecture')).toEqual({ type: 'PAUSE' });
    expect(parseVoiceCommand('lecture page suivante')).toEqual({ type: 'NEXT_PAGE' });
  });
});
