import type { VoiceCommand } from '../types';
import { parseFrenchNumber } from './frenchNumbers';
import { normalizeTranscript } from './normalize';

interface CommandRule {
  pattern: RegExp;
  command: VoiceCommand;
}

const COMMAND_RULES: readonly CommandRule[] = [
  {
    pattern: /\b(quitter plein ecran|quitter le plein ecran|sortir du plein ecran|reduire)\b/,
    command: { type: 'EXIT_FULLSCREEN' },
  },
  {
    pattern: /\b(plein ecran|agrandir)\b/,
    command: { type: 'ENTER_FULLSCREEN' },
  },
  {
    pattern: /\b(couper le son|coupe le son|muet|silence)\b/,
    command: { type: 'MUTE' },
  },
  {
    pattern: /\b(remettre le son|remets le son|activer le son|retablir le son)\b/,
    command: { type: 'UNMUTE' },
  },
  {
    pattern: /\b(double page|mode livre|deux pages)\b/,
    command: { type: 'SET_LAYOUT', mode: 'spread' },
  },
  {
    pattern: /\b(page simple|une page|mode simple)\b/,
    command: { type: 'SET_LAYOUT', mode: 'single' },
  },
  {
    pattern: /\b(stop|arreter|arrete|arret)\b/,
    command: { type: 'STOP' },
  },
  {
    pattern: /\b(pause|mettre en pause|mets en pause)\b/,
    command: { type: 'PAUSE' },
  },
  {
    pattern: /\b(debut|premiere page|couverture|retour au debut)\b/,
    command: { type: 'FIRST_PAGE' },
  },
  {
    pattern: /\b(fin|derniere page)\b/,
    command: { type: 'LAST_PAGE' },
  },
  {
    pattern: /\b(chapitre suivant)\b/,
    command: { type: 'NEXT_CHAPTER' },
  },
  {
    pattern: /\b(sommaire|table des matieres|chapitres)\b/,
    command: { type: 'OPEN_TOC' },
  },
  {
    pattern: /\b(lis la legende|lire la legende|lis la page|lire la page|narration)\b/,
    command: { type: 'READ_CAPTION' },
  },
  {
    pattern: /\b(page suivante|tourner la page|tourne la page|suivante|suivant|avance)\b/,
    command: { type: 'NEXT_PAGE' },
  },
  {
    pattern: /\b(page precedente|precedente|precedent|recule|retour)\b/,
    command: { type: 'PREV_PAGE' },
  },
];

const PLAY_RULE: CommandRule = {
  pattern: /\b(lecture|lire|demarrer|demarre|lancer le diaporama|diaporama|play)\b/,
  command: { type: 'PLAY' },
};

const GO_TO_PAGE_REGEX = /\b(?:aller a la |va a la )?page\s+([a-z0-9\s]+)$/;

export interface ParseVoiceOptions {
  wakeWord?: string;
}

export function parseVoiceCommand(
  rawTranscript: string,
  options: ParseVoiceOptions = {},
): VoiceCommand | null {
  let normalized = normalizeTranscript(rawTranscript);
  if (normalized === '') {
    return null;
  }

  const wakeWord = options.wakeWord ? normalizeTranscript(options.wakeWord) : '';
  if (wakeWord !== '') {
    if (normalized === wakeWord) {
      return null;
    }
    const prefix = `${wakeWord} `;
    if (!normalized.startsWith(prefix)) {
      return null;
    }
    normalized = normalized.slice(prefix.length).trim();
    if (normalized === '') {
      return null;
    }
  }

  // Commande exacte "son" pour rétablir l'audio sans faux positifs ("à son tour", "son album")
  if (normalized === 'son') {
    return { type: 'UNMUTE' };
  }

  for (const rule of COMMAND_RULES) {
    if (rule.pattern.test(normalized)) {
      return rule.command;
    }
  }

  const pageMatch = GO_TO_PAGE_REGEX.exec(normalized);
  if (pageMatch?.[1]) {
    const pageNumber = parseFrenchNumber(pageMatch[1]);
    if (pageNumber !== null) {
      return { type: 'GO_TO_PAGE', pageNumber };
    }
  }

  if (PLAY_RULE.pattern.test(normalized)) {
    return PLAY_RULE.command;
  }

  return null;
}
