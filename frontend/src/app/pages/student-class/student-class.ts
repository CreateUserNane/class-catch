import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable, catchError, forkJoin, of } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { ClassService } from '../../services/class.service';
import { Lesson } from '../../models/lesson';
import { SchoolClass } from '../../models/class';
import { User } from '../../models/user';
import { AppShell } from '../../shared/shell/shell';
import { InitialsPipe } from '../../shared/pipes/initials';
import { ToastService } from '../../shared/toast/toast.service';
import { classAccentToken } from '../../shared/class-accent';
import { copyText } from '../../shared/copy-text';
import { RealtimeService } from '../../services/realtime.service';
import { Subscription } from 'rxjs';
import { ClassAnnouncement } from '../../models/class-announcement';

@Component({
  selector: 'app-student-class',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe, AppShell, InitialsPipe, FormsModule],
  templateUrl: './student-class.html',
  styleUrl: './student-class.css',
})
export class StudentClass implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly classService = inject(ClassService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly realtime = inject(RealtimeService);
  private realtimeSubscription = new Subscription();

  protected readonly user = this.authService.user;
  protected readonly classAccent = classAccentToken;

  protected readonly loading = signal(true);
  protected readonly errorMessage = signal('');
  protected readonly refreshError = signal('');
  protected readonly schoolClass = signal<SchoolClass | null>(null);
  protected readonly lessons = signal<Lesson[]>([]);
  protected readonly classmates = signal<User[]>([]);
  protected readonly announcements = signal<ClassAnnouncement[]>([]);
  protected readonly activeTab = signal<'lessons' | 'classmates'>('lessons');
  protected readonly recapTitle = signal('');
  protected readonly recapDescription = signal('');
  protected readonly recapDate = signal('');
  protected readonly recapInstructions = signal('');
  protected readonly creatingRecap = signal(false);
  protected readonly createContentError = signal('');

  protected readonly className = computed(() => this.schoolClass()?.name ?? 'Class');
  protected readonly classCode = computed(() => this.schoolClass()?.code ?? '');
  protected readonly description = computed(() => this.schoolClass()?.description ?? '');
  protected readonly teacherName = computed(() => this.schoolClass()?.teacher?.name ?? 'Teacher');
  protected readonly representative = computed(() => this.schoolClass()?.representative ?? null);
  protected readonly studentCount = computed(() => this.classmates().length);

  protected readonly isRepresentative = computed(() => {
    const user = this.user();
    const schoolClass = this.schoolClass();

    if (!user || !schoolClass) {
      return false;
    }

    return Number(schoolClass.representative_id) === Number(user.id)
      || Number(schoolClass.representative?.id) === Number(user.id);
  });

  protected readonly canPublishRecap = computed(() =>
    !!this.recapTitle().trim() && !!this.recapDate() && !!this.recapInstructions().trim(),
  );

  protected readonly summaryCount = computed(
    () => this.lessons().filter((lesson) => !!lesson.summary).length,
  );

  protected readonly photoCount = computed(() =>
    this.lessons().reduce(
      (total, lesson) => total + (lesson.files ?? []).filter((file) => file.type === 'photo').length,
      0,
    ),
  );

  ngOnInit(): void {
    const subscription = this.route.paramMap.subscribe((params) => {
      const id = Number(params.get('id'));

      this.realtimeSubscription.unsubscribe();
      if (!Number.isInteger(id) || id <= 0) {
        this.loading.set(false);
        this.errorMessage.set('This class link is invalid.');
        return;
      }

      this.realtimeSubscription = this.realtime.watchClass(id).subscribe(() => this.loadClass(id));
      this.loadClass(id);
    });

    this.destroyRef.onDestroy(() => {
      subscription.unsubscribe();
      this.realtimeSubscription.unsubscribe();
    });
  }

  protected setActiveTab(tab: 'lessons' | 'classmates'): void {
    this.activeTab.set(tab);
  }

  protected copyCode(): void {
    const code = this.classCode();

    if (!code) {
      return;
    }

    void copyText(code).then((copied) => this.toast.show(copied ? `Class code ${code} copied!` : `Class code: ${code}`));
  }

  protected materialCount(lesson: Lesson): number {
    return (lesson.files ?? []).filter((file) => file.type === 'material').length;
  }

  protected photoCountFor(lesson: Lesson): number {
    return (lesson.files ?? []).filter((file) => file.type === 'photo').length;
  }

  protected createRecap(): void {
    const schoolClass = this.schoolClass();
    if (!schoolClass || !this.isRepresentative()) return;
    if (!this.canPublishRecap()) {
      this.createContentError.set('Add a title, session date, and catch-up notes before publishing.');
      return;
    }
    this.creatingRecap.set(true);
    this.createContentError.set('');
    this.classService.createLesson(schoolClass.id, {
      title: this.recapTitle().trim(),
      description: this.recapDescription().trim(),
      session_date: this.recapDate(),
      instructions: this.recapInstructions().trim(),
      published: true,
    }).subscribe({
      next: (lesson) => {
        this.lessons.update((items) => [lesson, ...items]);
        this.recapTitle.set(''); this.recapDescription.set(''); this.recapDate.set(''); this.recapInstructions.set('');
        this.creatingRecap.set(false);
        this.toast.show('Recap published for your class.');
      },
      error: (error) => {
        this.creatingRecap.set(false);
        this.createContentError.set(error?.error?.message || 'Could not publish the recap.');
      },
    });
  }

  private loadClass(classId: number): void {
    const isRefresh = this.schoolClass()?.id === classId;
    if (!isRefresh) {
      this.loading.set(true);
      this.errorMessage.set('');
    }
    this.refreshError.set('');

    const failedSections: string[] = [];
    const loadOptional = <T>(request: Observable<T>, section: string, fallback: T) => request.pipe(
      catchError(() => {
        failedSections.push(section);
        return of(fallback);
      }),
    );

    forkJoin({
      schoolClass: this.classService.getClass(classId),
      classmates: loadOptional(this.classService.getClassMembers(classId), 'classmates', []),
      lessons: loadOptional(this.classService.getLessons(classId), 'lessons', []),
      announcements: loadOptional(this.classService.getAnnouncements(classId), 'announcements', []),
    }).subscribe({
      next: ({ schoolClass, classmates, lessons, announcements }) => {
        if (Number(this.route.snapshot.paramMap.get('id')) !== classId) {
          return;
        }

        this.schoolClass.set(schoolClass);
        const currentStudentId = this.user()?.id;
        this.classmates.set(classmates.filter((student) => student.id !== currentStudentId));
        this.lessons.set(lessons);
        this.announcements.set(announcements);
        this.refreshError.set(failedSections.length
          ? `Could not load ${failedSections.join(', ')}. Other class details are shown.`
          : '');
        this.loading.set(false);

      },
      error: (error) => {
        if (Number(this.route.snapshot.paramMap.get('id')) !== classId) {
          return;
        }

        this.loading.set(false);
        const message = error?.error?.message || 'Could not load this class.';
        if (isRefresh) {
          this.refreshError.set(message);
        } else {
          this.errorMessage.set(message);
        }
      },
    });
  }

}
