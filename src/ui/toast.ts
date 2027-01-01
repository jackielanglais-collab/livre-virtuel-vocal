export class ToastManager {
  private readonly element: HTMLElement;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(element: HTMLElement) {
    this.element = element;
  }

  show(message: string, durationMs = 2800): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    this.element.textContent = message;
    this.element.classList.remove('opacity-0', 'translate-y-2');
    this.element.classList.add('opacity-100', 'translate-y-0');

    this.timer = setTimeout(() => {
      this.hide();
    }, durationMs);
  }

  hide(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    this.element.classList.remove('opacity-100', 'translate-y-0');
    this.element.classList.add('opacity-0', 'translate-y-2');
  }

  destroy(): void {
    this.hide();
  }
}
