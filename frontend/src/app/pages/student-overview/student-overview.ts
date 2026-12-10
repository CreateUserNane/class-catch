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
import { RecentLessonsService } from '../../services/recent-lessons.service';
import { RealtimeService } from '../../services/realtime.service';
import { Subscription } from 'rxjs';

interface RecentLesson {
  lesson: Lesson;
  classId: number;
  className: string;
}

interface ViewedLesson extends RecentLesson {
  viewedAt: number;
}

@Component({
  selector: 'app-student-dashboard',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, AppShell],
  templateUrl: './student-overview.html',
  styleUrl: './student-overview.css',
})
export class StudentDashboard implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly classService = inject(ClassService);
  private readonly recentLessonsService = inject(RecentLessonsService);
  private readonly router = inject(Router);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);
  private realtimeSubscriptions = new Subscription();

  protected readonly user = this.auth.user;
  protected readonly classAccent = classAccentToken;
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly lessonLoadWarning = signal('');
  protected readonly classes = signal<SchoolClass[]>([]);
  protected readonly recentLessons = signal<RecentLesson[]>([]);
  protected readonly deadlineTasks = signal<Assignment[]>([]);
  protected readonly overdueTaskCount = signal(0);
  protected readonly dueSoonTaskCount = signal(0);
  protected readonly deadlineSummaryLoading = signal(true);
  protected readonly deadlineSummaryError = signal('');
  protected readonly allLessons = signal<RecentLesson[]>([]);
  protected readonly recentlyViewed = computed<ViewedLesson[]>(() =>
    this.recentLessonsService.visits().flatMap((visit) => {
      const item = this.allLessons().find((entry) => entry.lesson.id === visit.lessonId);
      return item ? [{ ...item, viewedAt: visit.viewedAt }] : [];
    }).slice(0, 5),
  );
  protected readonly totalLessonCount = signal(0);
  protected readonly approvedCount = computed(() => this.classes().filter((item) => item.membership_status === 'approved').length);
  protected readonly pendingCount = computed(() => this.classes().filter((item) => item.membership_status === 'pending').length);

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.realtimeSubscriptions.unsubscribe());
    this.loadDashboard();
  }

  private loadDashboard(): void {
    this.lessonLoadWarning.set('');
    const userId = this.user()?.id;
    if (userId) this.recentLessonsService.loadForUser(userId);

    this.classService.getJoinedClasses().subscribe({
      next: (classes) => {
        this.error.set('');
        this.classes.set(classes);
        this.loadDeadlineSummary();
        this.realtimeSubscriptions.unsubscribe();
        this.realtimeSubscriptions = new Subscription();
        this.realtimeSubscriptions.add(
          this.realtime.watchClasses(classes.map((schoolClass) => schoolClass.id)).subscribe(() => this.loadDashboard()),
        );
        const approved = classes.filter((item) => item.membership_status === 'approved');
        if (approved.length === 0) {
          this.allLessons.set([]);
          this.recentLessons.set([]);
          this.totalLessonCount.set(0);
          this.loading.set(false);
          return;
        }
        const failedClasses: string[] = [];
        forkJoin(approved.map((schoolClass) =>
          this.classService.getLessons(schoolClass.id).pipe(
            map((lessons) => lessons.map((lesson) => ({ lesson, classId: schoolClass.id, className: schoolClass.name }))),
            catchError(() => {
              failedClasses.push(schoolClass.name);
              return of([] as RecentLesson[]);
            }),
          ),
        )).subscribe({
          next: (groups) => {
            this.lessonLoadWarning.set(failedClasses.length
              ? `Could not load lessons from ${failedClasses.join(', ')}. ${failedClasses.length < approved.length ? 'Other classes loaded successfully.' : 'Try refreshing to load them.'}`
              : '');
            const allLessons = groups.flat();
            this.totalLessonCount.set(allLessons.length);
            const sortedLessons = allLessons.sort((a, b) => b.lesson.created_at.localeCompare(a.lesson.created_at));
            this.allLessons.set(sortedLessons);
            this.recentLessons.set(sortedLessons.slice(0, 6));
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
        this.deadlineSummaryError.set('');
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
}
