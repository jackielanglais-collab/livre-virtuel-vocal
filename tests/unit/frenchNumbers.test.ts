import { describe, expect, it } from 'vitest';

import { parseFrenchNumber } from '../../src/voice/frenchNumbers';

describe('parseFrenchNumber', () => {
  it('analyse les nombres en chiffres entre 1 et 999', () => {
    expect(parseFrenchNumber('1')).toBe(1);
    expect(parseFrenchNumber('12')).toBe(12);
    expect(parseFrenchNumber('250')).toBe(250);
    expect(parseFrenchNumber('0')).toBeNull();
    expect(parseFrenchNumber('1500')).toBeNull();
  });

  it('analyse les nombres français en toutes lettres', () => {
    expect(parseFrenchNumber('un')).toBe(1);
    expect(parseFrenchNumber('une')).toBe(1);
    expect(parseFrenchNumber('première')).toBe(1);
    expect(parseFrenchNumber('douze')).toBe(12);
    expect(parseFrenchNumber('vingt et un')).toBe(21);
    expect(parseFrenchNumber('trente-cinq')).toBe(35);
    expect(parseFrenchNumber('soixante dix huit')).toBe(78);
    expect(parseFrenchNumber('quatre vingt douze')).toBe(92);
    expect(parseFrenchNumber('cent quatre')).toBe(104);
    expect(parseFrenchNumber('deux cent cinquante')).toBe(250);
  });

  it('rejette les entrées non numériques', () => {
    expect(parseFrenchNumber('')).toBeNull();
    expect(parseFrenchNumber('de garde')).toBeNull();
    expect(parseFrenchNumber('bonjour')).toBeNull();
  });
});
