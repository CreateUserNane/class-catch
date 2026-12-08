import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth.service';

export interface NotificationPreferences { assignmentReminders: boolean; photoReviewUpdates: boolean; }
const DEFAULTS: NotificationPreferences = { assignmentReminders: true, photoReviewUpdates: true };

@Injectable({ providedIn: 'root' })
export class NotificationPreferencesService {
  private readonly auth = inject(AuthService);
  get(): NotificationPreferences {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(this.key()) ?? 'null');
      if (!raw || typeof raw !== 'object') return { ...DEFAULTS };
      const values = raw as Partial<NotificationPreferences>;
      return { assignmentReminders: values.assignmentReminders !== false, photoReviewUpdates: values.photoReviewUpdates !== false };
    } catch { return { ...DEFAULTS }; }
  }
  save(value: NotificationPreferences): void {
    try { localStorage.setItem(this.key(), JSON.stringify(value)); } catch { /* Preferences remain available until this page closes. */ }
  }
  private key(): string { return `classcatch_notification_preferences_${this.auth.user()?.id ?? 'guest'}`; }
}
