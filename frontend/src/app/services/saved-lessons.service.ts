import { effect, Injectable, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class SavedLessonsService {
  private readonly auth = inject(AuthService);
  readonly savedIds = signal<number[]>([]);

  constructor() {
    effect(() => {
      this.auth.user();
      this.savedIds.set(this.read());
    });
  }

  refresh(): void {
    this.savedIds.set(this.read());
  }

  toggle(lessonId: number): { saved: boolean; persisted: boolean } {
    if (!Number.isInteger(lessonId) || lessonId <= 0) {
      return { saved: false, persisted: false };
    }

    const ids = this.read();
    const isSaved = ids.includes(lessonId);
    const next = isSaved ? ids.filter((id) => id !== lessonId) : [...ids, lessonId];
    try {
      localStorage.setItem(this.storageKey(), JSON.stringify(next));
    } catch {
      return { saved: isSaved, persisted: false };
    }

    this.savedIds.set(next);
    return { saved: !isSaved, persisted: true };
  }

  isSaved(lessonId: number): boolean {
    return this.savedIds().includes(lessonId);
  }

  private read(): number[] {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(this.storageKey()) ?? '[]');
      return Array.isArray(value)
        ? [...new Set(value.filter((id): id is number => Number.isInteger(id) && id > 0))]
        : [];
    } catch {
      return [];
    }
  }

  private storageKey(): string {
    return `classcatch_saved_lessons_${this.auth.user()?.id ?? 'guest'}`;
  }
}
