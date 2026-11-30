import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { AuthService } from '../../services/auth.service';
import { ClassService } from '../../services/class.service';
import { Lesson } from '../../models/lesson';
import { SchoolClass } from '../../models/class';
import { Assignment } from '../../models/assignment';
import { AppShell } from '../../shared/shell/shell';
import { classAccentToken } from '../../shared/class-accent';
import { RealtimeService } from '../../services/realtime.service';
import { Subscription } from 'rxjs';

interface RecentLesson {
  lesson: Lesson;
  classId: number;
  className: string;
}

@Component({
  selector: 'app-teacher-dashboard',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, AppShell],
  templateUrl: './teacher-overview.html',
  styleUrl: './teacher-overview.css',
})
export class TeacherDashboard implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly classService = inject(ClassService);
  private readonly router = inject(Router);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);
  private realtimeSubscriptions = new Subscription();

  protected readonly user = this.auth.user;
  protected readonly classAccent = classAccentToken;
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly classes = signal<SchoolClass[]>([]);
  protected readonly recentLessons = signal<RecentLesson[]>([]);
  protected readonly lessonSearch = signal('');
  protected readonly lessonClassFilter = signal('');
  protected readonly lessonPage = signal(1);
  protected readonly lessonPageSize = 5;
  protected readonly filteredRecentLessons = computed(() => {
    const query = this.lessonSearch().trim().toLowerCase();
    const classId = this.lessonClassFilter();
    return this.recentLessons().filter((item) => {
      const matchesQuery = !query || `${item.lesson.title} ${item.className}`.toLowerCase().includes(query);
      return matchesQuery && (!classId || String(item.classId) === classId);
    });
  });
  protected readonly recentLessonLastPage = computed(() => Math.max(1, Math.ceil(this.filteredRecentLessons().length / this.lessonPageSize)));
  protected readonly visibleRecentLessons = computed(() => {
    const start = (this.lessonPage() - 1) * this.lessonPageSize;
    return this.filteredRecentLessons().slice(start, start + this.lessonPageSize);
  });
  protected readonly deadlineTasks = signal<Assignment[]>([]);
  protected readonly overdueTaskCount = signal(0);
  protected readonly dueSoonTaskCount = signal(0);
  protected readonly deadlineSummaryLoading = signal(true);
  protected readonly deadlineSummaryError = signal('');
  protected readonly studentCount = computed(() => this.classes().reduce((sum, item) => sum + (item.students_count ?? 0), 0));
  protected readonly pendingCount = computed(() => this.classes().reduce((sum, item) => sum + (item.pending_requests_count ?? 0), 0));

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.realtimeSubscriptions.unsubscribe());
    this.loadDashboard();
  }

  private loadDashboard(): void {
    this.classService.getClasses().subscribe({
      next: (classes) => {
        this.classes.set(classes);
        this.loadDeadlineSummary();
        this.realtimeSubscriptions.unsubscribe();
        this.realtimeSubscriptions = new Subscription();
        for (const schoolClass of classes) {
          this.realtimeSubscriptions.add(this.realtime.watchClass(schoolClass.id).subscribe(() => this.loadDashboard()));
        }
        if (classes.length === 0) {
          this.recentLessons.set([]);
          this.loading.set(false);
          return;
        }
        forkJoin(classes.map((schoolClass) =>
          this.classService.getLessons(schoolClass.id).pipe(
            map((lessons) => lessons.map((lesson) => ({ lesson, classId: schoolClass.id, className: schoolClass.name }))),
            catchError(() => of([] as RecentLesson[])),
          ),
        )).subscribe({
          next: (groups) => {
            const allLessons = groups.flat();
            this.recentLessons.set(allLessons.sort((a, b) => b.lesson.created_at.localeCompare(a.lesson.created_at)));
            this.loading.set(false);
          },
          error: () => this.loading.set(false),
        });
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Could not load your dashboard.');
        this.loading.set(false);
      },
    });
  }

  private loadDeadlineSummary(): void {
    forkJoin({
      overdue: this.classService.getAssignments({ status: 'overdue', per_page: 5 }),
      dueSoon: this.classService.getAssignments({ status: 'due_soon', per_page: 5 }),
      upcoming: this.classService.getAssignments({ status: 'upcoming', per_page: 5 }),
    }).subscribe({
      next: ({ overdue, dueSoon, upcoming }) => {
        this.overdueTaskCount.set(overdue.total);
        this.dueSoonTaskCount.set(dueSoon.total);
        const tasks = [...overdue.data, ...dueSoon.data, ...upcoming.data]
          .sort((a, b) => (a.due_at ?? '').localeCompare(b.due_at ?? ''));
        this.deadlineTasks.set(tasks.slice(0, 5));
        this.deadlineSummaryLoading.set(false);
      },
      error: () => {
        this.deadlineSummaryError.set('Could not load task deadlines.');
        this.deadlineSummaryLoading.set(false);
      },
    });
  }

  protected openLesson(lessonId: number): void {
    this.router.navigate(['/lessons', lessonId]);
  }

  protected moveRecentLessonPage(delta: number): void {
    this.lessonPage.set(Math.max(1, Math.min(this.recentLessonLastPage(), this.lessonPage() + delta)));
  }
}
