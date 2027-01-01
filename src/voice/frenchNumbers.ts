const UNITS: Readonly<Record<string, number>> = {
  zero: 0,
  un: 1,
  une: 1,
  premier: 1,
  premiere: 1,
  deux: 2,
  deuxieme: 2,
  trois: 3,
  troisieme: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
  onze: 11,
  douze: 12,
  treize: 13,
  quatorze: 14,
  quinze: 15,
  seize: 16,
};

const TENS: Readonly<Record<string, number>> = {
  vingt: 20,
  vingts: 20,
  trente: 30,
  quarante: 40,
  cinquante: 50,
  soixante: 60,
};

export function parseFrenchNumber(phrase: string): number | null {
  const cleaned = phrase
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned === '') {
    return null;
  }

  const digitMatch = /^\d{1,4}\b/.exec(cleaned);
  if (digitMatch) {
    const parsed = Number.parseInt(digitMatch[0], 10);
    return parsed >= 1 && parsed <= 999 ? parsed : null;
  }

  const tokens = cleaned.split(' ').filter((tok) => tok !== 'et');
  let total = 0;
  let current = 0;
  let matchedAny = false;
  let i = 0;

  while (i < tokens.length) {
    const tok = tokens[i];
    if (!tok) break;

    if (tok === 'cent' || tok === 'cents') {
      matchedAny = true;
      total += (current === 0 ? 1 : current) * 100;
      current = 0;
      i += 1;
      continue;
    }

    if (tok === 'quatre' && (tokens[i + 1] === 'vingt' || tokens[i + 1] === 'vingts')) {
      matchedAny = true;
      current += 80;
      i += 2;
      continue;
    }

    const tensVal = TENS[tok];
    if (tensVal !== undefined) {
      matchedAny = true;
      current += tensVal;
      i += 1;
      continue;
    }

    const unitVal = UNITS[tok];
    if (unitVal !== undefined) {
      matchedAny = true;
      current += unitVal;
      i += 1;
      continue;
    }

    // Stop dès qu'un mot non numérique apparaît (ex: "page douze s il te plait")
    break;
  }

  if (!matchedAny) {
    return null;
  }

  const result = total + current;
  return result >= 1 && result <= 999 ? result : null;
}
