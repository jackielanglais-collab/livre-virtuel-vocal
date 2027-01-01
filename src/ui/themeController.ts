import type { ThemeId } from '../types';

export const THEME_LABELS: Readonly<Record<ThemeId, string>> = {
  'cinema-dark': 'Sombre cinéma',
  'paper-sepia': 'Papier / Sépia',
  light: 'Clair',
  adaptive: 'Adaptatif',
};

const DEFAULT_ADAPTIVE_COLOR = '#121c2c';

export class ThemeController {
  private readonly targetElement: HTMLElement;
  private currentTheme: ThemeId;
  private adaptiveColor = DEFAULT_ADAPTIVE_COLOR;

  constructor(targetElement: HTMLElement, initialTheme: ThemeId = 'cinema-dark') {
    this.targetElement = targetElement;
    this.currentTheme = initialTheme;
    this.apply();
  }

  getTheme(): ThemeId {
    return this.currentTheme;
  }

  setTheme(theme: ThemeId): void {
    this.currentTheme = theme;
    this.apply();
  }

  setPageDominantColor(color?: string): void {
    if (!color) {
      this.adaptiveColor = DEFAULT_ADAPTIVE_COLOR;
    } else {
      this.adaptiveColor = color;
    }
    if (this.currentTheme === 'adaptive') {
      this.apply();
    }
  }

  private apply(): void {
    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const effectiveTheme: ThemeId =
      this.currentTheme === 'adaptive' && reducedMotion ? 'cinema-dark' : this.currentTheme;

    this.targetElement.setAttribute('data-theme', effectiveTheme);

    if (effectiveTheme === 'adaptive') {
      this.targetElement.style.backgroundColor = this.adaptiveColor;
    } else {
      this.targetElement.style.backgroundColor = '';
    }
  }
}
