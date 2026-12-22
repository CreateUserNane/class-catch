import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AppShell } from '../../shared/shell/shell';
import { ClassService } from '../../services/class.service';
import { SchoolClass } from '../../models/class';
import { Assignment, TaskProgressStatus } from '../../models/assignment';
import { Lesson } from '../../models/lesson';
import { NotificationCenterService } from '../../services/notification-center.service';

@Component({
  selector: 'app-catch-up', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppShell, DatePipe, FormsModule, RouterLink], templateUrl: './catch-up.html', styleUrl: './catch-up.css',
})
export class CatchUp implements OnInit {
  private readonly api = inject(ClassService);
  private readonly notifications = inject(NotificationCenterService);
  private readonly destroyRef = inject(DestroyRef);
  private recapSearchTimer: ReturnType<typeof setTimeout> | undefined;
  private taskSearchTimer: ReturnType<typeof setTimeout> | undefined;
  private taskRequestId = 0;
  private recapRequestId = 0;
  protected readonly minDate = this.formatDate(this.shiftYear(new Date(), -25));
  protected readonly maxDate = this.formatDate(new Date());
  protected readonly classes = signal<SchoolClass[]>([]);
  protected readonly tasks = signal<Assignment[]>([]);
  protected readonly taskTotal = signal(0);
  protected readonly recaps = signal<Lesson[]>([]);
  protected readonly recapTotal = signal(0);
  protected readonly recap = signal<Lesson | null>(null);
  protected readonly recapsLoading = signal(true);
  protected readonly findingRecap = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');
  protected readonly loading = signal(true);
  protected readonly taskPage = signal(1);
  protected readonly savingProgressIds = signal<number[]>([]);
  protected readonly progressUndo = signal<{ assignmentId: number; previous: TaskProgressStatus } | null>(null);
  protected readonly taskLastPage = signal(1);
  protected readonly selectedClass = signal('');
  protected readonly taskClass = signal('');
  protected readonly missedDate = signal('');
  protected readonly recapSubject = signal('');
  protected readonly recapClass = signal('');
  protected readonly taskSubject = signal('');
  protected readonly taskSearch = signal('');
  protected readonly dueFrom = signal('');
  protected readonly dueTo = signal('');
  protected readonly sessionFrom = signal('');
  protected readonly sessionTo = signal('');
  protected readonly recapSearch = signal('');
  protected readonly recapPage = signal(1);
  protected readonly recapLastPage = signal(1);
  protected readonly status = signal('');
  protected readonly subjects = computed(() => [...new Set(this.classes().map((item) => item.subject).filter((item): item is string => !!item))].sort());

  private shiftYear(date: Date, years: number): Date {
    const shifted = new Date(date);
    shifted.setFullYear(shifted.getFullYear() + years);
    return shifted;
  }

  private formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      if (this.recapSearchTimer) clearTimeout(this.recapSearchTimer);
      if (this.taskSearchTimer) clearTimeout(this.taskSearchTimer);
    });
    this.api.getJoinedClasses().subscribe({
      next: (classes) => { this.classes.set(classes.filter((item) => item.membership_status === 'approved')); this.loadTasks(); this.loadRecaps(); },
      error: () => { this.error.set('Could not load your classes.'); this.loading.set(false); this.recapsLoading.set(false); },
    });
  }

  protected findRecap(): void {
    if (this.findingRecap()) return;
    this.notice.set(''); this.error.set(''); this.recap.set(null);
    if (!this.selectedClass() || !this.missedDate()) { this.error.set('Choose a class and the date you missed.'); return; }
    const requestedClass = this.selectedClass();
    const requestedDate = this.missedDate();
    this.findingRecap.set(true);
    this.api.reportMissedDate(Number(requestedClass), requestedDate).subscribe({
      next: (result) => {
        if (this.selectedClass() === requestedClass && this.missedDate() === requestedDate) {
          this.recap.set(result.recap);
          this.notice.set(result.message ?? 'Recap found for this class date.');
        }
        this.findingRecap.set(false);
      },
      error: (err) => {
        if (this.selectedClass() === requestedClass && this.missedDate() === requestedDate) {
          this.error.set(err?.error?.message || 'Could not find that recap.');
        }
        this.findingRecap.set(false);
      },
    });
  }

  protected loadTasks(): void {
    const requestId = ++this.taskRequestId;
    if (this.taskSearchTimer) clearTimeout(this.taskSearchTimer);
    this.taskSearchTimer = undefined;
    this.loading.set(true);
    const filters: Record<string, string | number> = {};
    if (this.taskSubject()) filters['subject'] = this.taskSubject();
    if (this.taskSearch()) filters['search'] = this.taskSearch();
    if (this.dueFrom()) filters['due_from'] = this.dueFrom();
    if (this.dueTo()) filters['due_to'] = this.dueTo();
    if (this.status()) filters['status'] = this.status();
    if (this.taskClass()) filters['class_id'] = this.taskClass();
    filters['page'] = this.taskPage();
    this.api.getAssignments(filters).subscribe({
      next: (response) => {
        if (requestId !== this.taskRequestId) return;
        this.taskTotal.set(response.total);
        this.taskLastPage.set(response.last_page);
        if (this.taskPage() > response.last_page) {
          this.taskPage.set(response.last_page);
          this.loadTasks();
          return;
        }

        if (this.error() === 'Could not load your assignments.') this.error.set('');
        this.tasks.set(response.data);
        this.loading.set(false);
      },
      error: () => {
        if (requestId !== this.taskRequestId) return;
        this.error.set('Could not load your assignments.');
        this.loading.set(false);
      },
    });
  }

  protected loadRecaps(): void {
    const requestId = ++this.recapRequestId;
    if (this.recapSearchTimer) clearTimeout(this.recapSearchTimer);
    this.recapSearchTimer = undefined;
    this.recapsLoading.set(true);
    const filters: Record<string, string | number> = {};
    if (this.recapSubject()) filters['subject'] = this.recapSubject();
    if (this.recapClass()) filters['class_id'] = this.recapClass();
    if (this.sessionFrom()) filters['from'] = this.sessionFrom();
    if (this.sessionTo()) filters['to'] = this.sessionTo();
    if (this.recapSearch()) filters['search'] = this.recapSearch();
    filters['page'] = this.recapPage();
    this.api.getRecaps(filters).subscribe({
      next: (response) => {
        if (requestId !== this.recapRequestId) return;
        this.recapTotal.set(response.total);
        this.recapLastPage.set(response.last_page);
        if (this.recapPage() > response.last_page) {
          this.recapPage.set(response.last_page);
          this.loadRecaps();
          return;
        }

        if (this.error() === 'Could not load available recaps.') this.error.set('');
        this.recaps.set(response.data);
        this.recapsLoading.set(false);
      },
      error: () => {
        if (requestId !== this.recapRequestId) return;
        this.error.set('Could not load available recaps.');
        this.recapsLoading.set(false);
      },
    });
  }

  protected queueRecapSearch(value: string): void {
    this.recapSearch.set(value);
    this.recapPage.set(1);
    if (this.recapSearchTimer) clearTimeout(this.recapSearchTimer);
    this.recapSearchTimer = setTimeout(() => {
      this.recapSearchTimer = undefined;
      this.loadRecaps();
    }, 300);
  }

  protected queueTaskSearch(value: string): void {
    this.taskSearch.set(value);
    this.taskPage.set(1);
    if (this.taskSearchTimer) clearTimeout(this.taskSearchTimer);
    this.taskSearchTimer = setTimeout(() => {
      this.taskSearchTimer = undefined;
      this.loadTasks();
    }, 300);
  }

  protected updateStatus(task: Assignment, value: string): void {
    if (this.savingProgressIds().includes(task.id)) return;

    const status = value as TaskProgressStatus;
    const previousStatus = task.status ?? 'not_started';
    this.savingProgressIds.update((ids) => [...ids, task.id]);
    this.api.updateAssignmentProgress(task.id, status).subscribe({
      next: () => {
        this.savingProgressIds.update((ids) => ids.filter((id) => id !== task.id));
        if (this.error() === 'Could not update task progress. Please try again.') this.error.set('');
        this.progressUndo.set(status === previousStatus ? null : { assignmentId: task.id, previous: previousStatus });
        this.notifications.add({ id: `progress-${task.id}-${status}-${Date.now()}`, title: 'Task progress updated', message: `${task.title} is now marked ${status.replace('_', ' ')}.` });
        this.loadTasks();
      },
      error: () => {
        this.tasks.update((items) => items.map((item) => item.id === task.id
          ? { ...item, status: previousStatus }
          : item,
        ));
        this.error.set('Could not update task progress. Please try again.');
        this.savingProgressIds.update((ids) => ids.filter((id) => id !== task.id));
      },
    });
  }

  protected undoProgress(task: Assignment): void {
    const undo = this.progressUndo();
    if (!undo || undo.assignmentId !== task.id) return;
    this.progressUndo.set(null);
    this.updateStatus(task, undo.previous);
  }

  protected resetFilters(): void { this.recapSubject.set(''); this.recapClass.set(''); this.taskSubject.set(''); this.taskSearch.set(''); this.dueFrom.set(''); this.dueTo.set(''); this.sessionFrom.set(''); this.sessionTo.set(''); this.status.set(''); this.taskClass.set(''); this.recapSearch.set(''); this.taskPage.set(1); this.recapPage.set(1); this.loadTasks(); this.loadRecaps(); }
  protected clearRecapFilters(): void { this.recapSubject.set(''); this.recapClass.set(''); this.sessionFrom.set(''); this.sessionTo.set(''); this.recapSearch.set(''); this.recapPage.set(1); this.loadRecaps(); }
  protected moveTaskPage(delta: number): void { this.taskPage.set(Math.max(1, Math.min(this.taskLastPage(), this.taskPage() + delta))); this.loadTasks(); }
  protected moveRecapPage(delta: number): void { this.recapPage.set(Math.max(1, Math.min(this.recapLastPage(), this.recapPage() + delta))); this.loadRecaps(); }
}
