export const DEFAULT_CANVAS_COLOR = '#0f172a';
export const DEFAULT_AMBIENT_INTERVAL_MS = 5000;

export function getSafeDarkAmbientColor(randomFn: () => number = Math.random): string {
  const hue = Math.floor(randomFn() * 360);
  const saturation = 35 + Math.floor(randomFn() * 26); // 35% à 60%
  const lightness = 12 + Math.floor(randomFn() * 11); // 12% à 22% (contraste WCAG AA)
  return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
}

export interface AmbianceOptions {
  targetElement: HTMLElement;
  intervalMs?: number;
  onChange?: (enabled: boolean, message: string) => void;
}

export class AmbianceController {
  private readonly targetElement: HTMLElement;
  private readonly intervalMs: number;
  private readonly onChange?: (enabled: boolean, message: string) => void;
  private autoEnabled = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly handleVisibilityChange: () => void;

  constructor(options: AmbianceOptions) {
    this.targetElement = options.targetElement;
    this.intervalMs = options.intervalMs ?? DEFAULT_AMBIENT_INTERVAL_MS;
    this.onChange = options.onChange;

    this.targetElement.style.backgroundColor = DEFAULT_CANVAS_COLOR;

    this.handleVisibilityChange = () => {
      if (document.hidden) {
        this.stopTimer();
      } else if (this.autoEnabled && !this.prefersReducedMotion()) {
        this.startTimer();
      }
    };

    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  isEnabled(): boolean {
    return this.autoEnabled;
  }

  toggle(): boolean {
    if (!this.autoEnabled && this.prefersReducedMotion()) {
      this.onChange?.(false, 'Cycle désactivé (préférence de mouvement réduit active).');
      return false;
    }

    this.autoEnabled = !this.autoEnabled;
    if (this.autoEnabled) {
      this.applyNextColor();
      if (!document.hidden) {
        this.startTimer();
      }
      this.onChange?.(true, 'Ambiance évolutive activée');
    } else {
      this.stopTimer();
      this.targetElement.style.backgroundColor = DEFAULT_CANVAS_COLOR;
      this.onChange?.(false, 'Ambiance évolutive désactivée');
    }

    return this.autoEnabled;
  }

  applyNextColor(): void {
    this.targetElement.style.backgroundColor = getSafeDarkAmbientColor();
  }

  destroy(): void {
    this.stopTimer();
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private startTimer(): void {
    this.stopTimer();
    this.timer = setInterval(() => {
      if (this.autoEnabled && !document.hidden && !this.prefersReducedMotion()) {
        this.applyNextColor();
      }
    }, this.intervalMs);
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private prefersReducedMotion(): boolean {
    if (typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
}
