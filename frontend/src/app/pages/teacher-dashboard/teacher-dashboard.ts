import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { ClassService } from '../../services/class.service';
import { SchoolClass } from '../../models/class';
import { AppShell } from '../../shared/shell/shell';
import { ToastService } from '../../shared/toast/toast.service';
import { classAccentToken } from '../../shared/class-accent';
import { copyText } from '../../shared/copy-text';

@Component({
  selector: 'app-teacher-classes',
  imports: [ReactiveFormsModule, RouterLink, AppShell],
  templateUrl: './teacher-dashboard.html',
  styleUrl: './teacher-dashboard.css',
})
export class TeacherClasses implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly classService = inject(ClassService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly user = this.authService.user;

  protected readonly classAccent = classAccentToken;
  protected readonly classes = signal<SchoolClass[]>([]);
  protected readonly loading = signal(false);
  protected readonly creating = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly modalOpen = signal(false);
  protected readonly showArchived = signal(false);
  protected readonly visibleClasses = computed(() => this.classes().filter((item) => !!item.is_archived === this.showArchived()));

  protected readonly form = this.formBuilder.group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    subject: ['', [Validators.maxLength(100)]],
    description: ['', [Validators.maxLength(1000)]],
  });

  ngOnInit(): void {
    this.loadClasses();
  }

  protected openCreateModal(): void {
    this.form.reset();
    this.errorMessage.set('');
    this.modalOpen.set(true);
  }

  protected closeCreateModal(): void {
    if (this.creating()) return;
    this.modalOpen.set(false);
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.creating.set(true);
    this.errorMessage.set('');

    const value = this.form.getRawValue();

    this.classService
      .createClass({
        name: value.name ?? '',
        subject: value.subject ?? '',
        description: value.description ?? '',
      })
      .subscribe({
        next: (schoolClass) => {
          this.showArchived.set(false);
          this.classes.update((classes) => [schoolClass, ...classes]);
          this.creating.set(false);
          this.modalOpen.set(false);
          this.form.reset();
          this.toast.show(`Class "${schoolClass.name}" created successfully.`);
        },
        error: (error) => {
          this.creating.set(false);
          this.errorMessage.set(error?.error?.message || 'Could not create class.');
        },
      });
  }

  protected copyCode(code: string): void {
    void copyText(code).then((copied) => this.toast.show(copied ? `Class code ${code} copied!` : `Class code: ${code}`));
  }

  protected viewClass(classId: number): void {
    this.router.navigate(['/classes', classId]);
  }

  protected toggleArchive(schoolClass: SchoolClass): void {
    this.classService.updateClass(schoolClass.id, { is_archived: !schoolClass.is_archived }).subscribe({
      next: (updated) => { this.classes.update((items) => items.map((item) => item.id === updated.id ? updated : item)); this.toast.show(updated.is_archived ? 'Class archived.' : 'Class restored.'); },
      error: (error) => this.toast.error(error?.error?.message || 'Could not update the class archive status.'),
    });
  }

  protected toggleArchivedView(): void { this.showArchived.update((value) => !value); }

  private loadClasses(): void {
    this.loading.set(true);
    this.errorMessage.set('');

    this.classService.getClasses(true).subscribe({
      next: (classes) => {
        this.classes.set(classes);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.errorMessage.set(error?.error?.message || 'Could not load classes.');
      },
    });
  }
}
