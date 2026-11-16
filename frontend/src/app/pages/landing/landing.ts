import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-landing',
  imports: [RouterLink],
  templateUrl: './landing.html',
  styleUrl: './landing.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingPage {
  protected readonly previewRole = signal<'teacher' | 'student'>('teacher');

  protected setPreviewRole(role: 'teacher' | 'student'): void {
    this.previewRole.set(role);
  }
}
