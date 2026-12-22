import { Injectable, signal } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class ToastService {
  private readonly notificationSignal = signal<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  private readonly dismissingSignal = signal(false);
  private timer: ReturnType<typeof setTimeout> | null = null;

  readonly notification = this.notificationSignal.asReadonly();
  readonly dismissing = this.dismissingSignal.asReadonly();

  show(message: string, type: 'success' | 'error' | 'info' = 'success'): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }

    this.dismissingSignal.set(false);
    this.notificationSignal.set({ message, type });
    this.timer = setTimeout(() => this.beginDismiss(), type === 'error' ? 5000 : 3200);
  }

  error(message: string): void { this.show(message, 'error'); }
  info(message: string): void { this.show(message, 'info'); }

  dismiss(): void {
    this.beginDismiss();
  }

  private beginDismiss(): void {
    if (!this.notificationSignal() || this.dismissingSignal()) return;

    if (this.timer) {
      clearTimeout(this.timer);
    }

    this.dismissingSignal.set(true);
    this.timer = setTimeout(() => {
      this.notificationSignal.set(null);
      this.dismissingSignal.set(false);
      this.timer = null;
    }, 160);
  }
}
