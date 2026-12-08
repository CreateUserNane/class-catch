import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AppShell } from '../../shared/shell/shell';
import { AuthService } from '../../services/auth.service';
import { NotificationPreferences, NotificationPreferencesService } from '../../services/notification-preferences.service';

@Component({ selector: 'app-settings', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush, imports: [AppShell, FormsModule], templateUrl: './settings.html' })
export class SettingsPage {
  private readonly preferences = inject(NotificationPreferencesService);
  protected readonly role = inject(AuthService).user;
  protected readonly value = signal<NotificationPreferences>(this.preferences.get());
  protected readonly saved = signal(false);
  protected readonly saveFailed = signal(false);
  protected update(key: keyof NotificationPreferences, checked: boolean): void { this.value.update((value) => ({ ...value, [key]: checked })); this.saved.set(false); this.saveFailed.set(false); }
  protected save(): void { const didSave = this.preferences.save(this.value()); this.saved.set(didSave); this.saveFailed.set(!didSave); }
}
