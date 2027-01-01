import type { VoiceCommand } from '../types';
import { normalizeTranscript } from './normalize';

interface CommandRule {
  pattern: RegExp;
  command: VoiceCommand;
}

const COMMAND_RULES: readonly CommandRule[] = [
  {
    pattern: /\b(stop|arreter|arrete|arret)\b/,
    command: { type: 'STOP' },
  },
  {
    pattern: /\b(pause|mettre en pause|mets en pause)\b/,
    command: { type: 'PAUSE' },
  },
  {
    pattern: /\b(page suivante|suivante|suivant)\b/,
    command: { type: 'NEXT_PAGE' },
  },
  {
    pattern: /\b(page precedente|precedente|precedent)\b/,
    command: { type: 'PREV_PAGE' },
  },
  {
    pattern: /\b(lecture|lire|demarrer|demarre|play)\b/,
    command: { type: 'PLAY' },
  },
];

export function parseVoiceCommand(rawTranscript: string): VoiceCommand | null {
  const normalized = normalizeTranscript(rawTranscript);
  if (normalized === '') {
    return null;
  }

  for (const rule of COMMAND_RULES) {
    if (rule.pattern.test(normalized)) {
      return rule.command;
    }
  }

  return null;
}
