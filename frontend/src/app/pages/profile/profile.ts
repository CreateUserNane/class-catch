import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AppShell } from '../../shared/shell/shell';
import { AuthService } from '../../services/auth.service';

@Component({ selector: 'app-profile', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush, imports: [AppShell, FormsModule], templateUrl: './profile.html' })
export class ProfilePage {
  private readonly auth = inject(AuthService);
  protected readonly user = this.auth.user;
  protected readonly name = signal(this.user()?.name ?? '');
  protected readonly saving = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');

  protected save(): void {
    const name = this.name().trim();
    if (!name || this.saving()) return;
    this.saving.set(true); this.notice.set(''); this.error.set('');
    this.auth.updateProfile(name).subscribe({
      next: () => { this.saving.set(false); this.notice.set('Your name was updated.'); },
      error: (err) => { this.saving.set(false); this.error.set(err?.error?.message || 'Could not update your profile.'); },
    });
  }
}
