import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ClassJoinRequest, SchoolClass } from '../../models/class';
import { LessonFile } from '../../models/lesson-file';
import { TeacherJoinRequestEntry, TeacherLessonEntry, TeacherWorkspaceService } from '../../services/teacher-workspace.service';
import { ClassService } from '../../services/class.service';
import { AppShell } from '../../shared/shell/shell';
import { ToastService } from '../../shared/toast/toast.service';
import { classAccentToken } from '../../shared/class-accent';
import { RealtimeService } from '../../services/realtime.service';
import { Subscription } from 'rxjs';

type TeacherHubPage = 'lessons' | 'review';
type LessonResourceFilter = 'all' | 'powerpoint' | 'pdf' | 'documents' | 'photos';
type LessonDateOrder = 'newest' | 'oldest';

interface PendingPhotoEntry {
  file: LessonFile;
  lessonId: number;
  lessonTitle: string;
  schoolClass: SchoolClass;
}

interface ReviewedPhotoEntry extends PendingPhotoEntry { decision: 'approved' | 'rejected'; reviewer: string; reviewedAt: string; }

@Component({
  selector: 'app-teacher-hub',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, AppShell],
  templateUrl: './teacher-hub.html',
  styleUrls: ['../../shared/hub-base.css', './teacher-hub.css'],
})
export class TeacherHub implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly workspaceService = inject(TeacherWorkspaceService);
  private readonly classService = inject(ClassService);
  private readonly toast = inject(ToastService);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);
  private realtimeSubscriptions = new Subscription();
  private hasLoadedWorkspace = false;

  protected readonly page = signal<TeacherHubPage>('lessons');
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly lessons = signal<TeacherLessonEntry[]>([]);
  protected readonly joinRequests = signal<TeacherJoinRequestEntry[]>([]);
  protected readonly busyRequestId = signal<number | null>(null);
  protected readonly busyPhotoId = signal<number | null>(null);
  protected readonly searchTerm = signal('');
  protected readonly selectedClass = signal('all');
  protected readonly resourceFilter = signal<LessonResourceFilter>('all');
  protected readonly dateOrder = signal<LessonDateOrder>('newest');
  protected readonly lessonPage = signal(1);
  protected readonly lessonPageSize = 5;
  protected readonly classAccent = classAccentToken;
  protected readonly photoPreviews = signal<Record<number, string>>({});

  protected readonly title = computed(() => this.page() === 'review' ? 'Review Queue' : 'Lessons');
  protected readonly description = computed(() => this.page() === 'review'
    ? 'Review student class join requests and classroom photos.'
    : 'Browse lessons and AI summaries across your classes.');

  protected readonly classOptions = computed(() => {
    const unique = new Map<number, string>();
    this.lessons().forEach(({ schoolClass }) => unique.set(schoolClass.id, schoolClass.name));
    return Array.from(unique, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  });

  protected readonly filteredLessons = computed(() => {
    const query = this.searchTerm().trim().toLocaleLowerCase();
    const selectedClass = this.selectedClass();
    const resource = this.resourceFilter();

    return this.lessons()
      .filter(({ lesson, schoolClass }) =>
        (!query || `${lesson.title} ${schoolClass.name} ${(lesson.files ?? []).map((file) => file.original_name).join(' ')}`.toLocaleLowerCase().includes(query)) &&
        (selectedClass === 'all' || schoolClass.id === Number(selectedClass)) &&
        this.hasResource(lesson.files ?? [], resource),
      )
      .sort((a, b) => this.dateOrder() === 'newest'
        ? b.lesson.created_at.localeCompare(a.lesson.created_at)
        : a.lesson.created_at.localeCompare(b.lesson.created_at));
  });
  protected readonly lessonLastPage = computed(() => Math.max(1, Math.ceil(this.filteredLessons().length / this.lessonPageSize)));
  protected readonly visibleLessons = computed(() => {
    const start = (this.lessonPage() - 1) * this.lessonPageSize;
    return this.filteredLessons().slice(start, start + this.lessonPageSize);
  });

  protected readonly pendingPhotos = computed<PendingPhotoEntry[]>(() =>
    this.lessons().flatMap(({ lesson, schoolClass }) =>
      (lesson.files ?? [])
        .filter((file) => file.type === 'photo' && file.status === 'pending')
        .map((file) => ({ file, lessonId: lesson.id, lessonTitle: lesson.title, schoolClass })),
    ),
  );
  protected readonly reviewedPhotos = computed<ReviewedPhotoEntry[]>(() =>
    this.lessons().flatMap(({ lesson, schoolClass }) => (lesson.files ?? []).flatMap((file) => {
      const history = file.moderation_history ?? [];
      const latest = history[history.length - 1];
      return file.type === 'photo' && latest ? [{ file, lessonId: lesson.id, lessonTitle: lesson.title, schoolClass, decision: latest.status, reviewer: latest.teacher?.name ?? 'Teacher', reviewedAt: latest.created_at }] : [];
    })).sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt)),
  );

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      this.realtimeSubscriptions.unsubscribe();
      Object.values(this.photoPreviews()).forEach((url) => URL.revokeObjectURL(url));
    });
    this.route.data.subscribe((data) => {
      const page = data['teacherHubPage'];
      if (page === 'lessons' || page === 'review') this.page.set(page);
    });
    this.load();
  }

  protected openLesson(lessonId: number): void {
    this.router.navigate(['/lessons', lessonId]);
  }

  protected openClass(classId: number): void {
    this.router.navigate(['/classes', classId]);
  }

  protected photoPreview(fileId: number): string | null {
    return this.photoPreviews()[fileId] ?? null;
  }

  protected downloadPhoto(file: LessonFile): void {
    this.classService.downloadLessonFile(file.id, file.original_name);
  }

  protected resetFilters(): void {
    this.searchTerm.set('');
    this.selectedClass.set('all');
    this.resourceFilter.set('all');
    this.dateOrder.set('newest');
    this.lessonPage.set(1);
  }

  protected moveLessonPage(delta: number): void {
    this.lessonPage.set(Math.max(1, Math.min(this.lessonLastPage(), this.lessonPage() + delta)));
  }

  private hasResource(files: NonNullable<TeacherLessonEntry['lesson']['files']>, filter: LessonResourceFilter): boolean {
    if (filter === 'all') return true;
    return files.some((file) => {
      if (filter === 'photos') return file.type === 'photo';
      if (file.type !== 'material') return false;
      const name = file.original_name.toLowerCase();
      if (filter === 'powerpoint') return /\.(ppt|pptx)$/.test(name);
      if (filter === 'pdf') return name.endsWith('.pdf');
      return /\.(doc|docx)$/.test(name);
    });
  }

  protected approveJoinRequest(entry: TeacherJoinRequestEntry): void {
    if (this.busyRequestId() !== null) return;
    this.busyRequestId.set(entry.request.id);
    this.classService.approveJoinRequest(entry.schoolClass.id, entry.request.id).subscribe({
      next: (_request: ClassJoinRequest) => {
        this.joinRequests.update((items) => items.filter((item) => item.request.id !== entry.request.id));
        this.busyRequestId.set(null);
        this.toast.show(`${entry.request.student.name} joined ${entry.schoolClass.name}.`);
      },
      error: (error) => {
        this.busyRequestId.set(null);
        this.toast.show(error?.error?.message || 'Could not approve this join request.');
      },
    });
  }

  protected rejectJoinRequest(entry: TeacherJoinRequestEntry): void {
    if (this.busyRequestId() !== null) return;
    this.busyRequestId.set(entry.request.id);
    this.classService.rejectJoinRequest(entry.schoolClass.id, entry.request.id).subscribe({
      next: () => {
        this.joinRequests.update((items) => items.filter((item) => item.request.id !== entry.request.id));
        this.busyRequestId.set(null);
        this.toast.show(`${entry.request.student.name}'s request was rejected.`);
      },
      error: (error) => {
        this.busyRequestId.set(null);
        this.toast.show(error?.error?.message || 'Could not reject this join request.');
      },
    });
  }

  protected moderatePhoto(entry: PendingPhotoEntry, status: 'approved' | 'rejected'): void {
    if (this.busyPhotoId() !== null) return;
    this.busyPhotoId.set(entry.file.id);
    this.classService.moderatePhoto(entry.file.id, status).subscribe({
      next: (updated) => {
        this.lessons.update((items) => items.map((item) => item.lesson.id === entry.lessonId
          ? { ...item, lesson: { ...item.lesson, files: (item.lesson.files ?? []).map((file) =>
              file.id === entry.file.id ? updated : file,
            ) } }
          : item,
        ));
        this.busyPhotoId.set(null);
        this.toast.show(status === 'approved' ? 'Photo approved and published to the class.' : 'Photo rejected.');
      },
      error: (error) => {
        this.busyPhotoId.set(null);
        this.toast.show(error?.error?.message || 'Could not update this photo review.');
      },
    });
  }

  private load(): void {
    if (!this.hasLoadedWorkspace) this.loading.set(true);
    this.error.set('');
    this.workspaceService.load().subscribe({
      next: (workspace) => {
        this.error.set(workspace.warnings.length
          ? `${workspace.warnings.join(', ')} could not be loaded. Showing the rest of your workspace.`
          : '');
        this.realtimeSubscriptions.unsubscribe();
        this.realtimeSubscriptions = new Subscription();
        this.realtimeSubscriptions.add(
          this.realtime.watchClasses(workspace.classes.map((schoolClass) => schoolClass.id)).subscribe(() => this.load()),
        );
        this.lessons.set(workspace.lessons);
        this.lessonPage.set(Math.min(this.lessonPage(), this.lessonLastPage()));
        Object.values(this.photoPreviews()).forEach((url) => URL.revokeObjectURL(url));
        this.photoPreviews.set({});
        workspace.lessons.flatMap(({ lesson }) => lesson.files ?? [])
          .filter((file) => file.type === 'photo' && file.status === 'pending')
          .forEach((file) => this.classService.getLessonFileContent(file.id).subscribe({
            next: (blob) => this.photoPreviews.update((current) => ({
              ...current,
              [file.id]: URL.createObjectURL(blob),
            })),
          }));
        this.joinRequests.set(workspace.joinRequests);
        this.hasLoadedWorkspace = true;
        this.loading.set(false);
      },
      error: (error) => {
        this.hasLoadedWorkspace = true;
        this.error.set(error?.error?.message || 'Could not load your teaching workspace.');
        this.loading.set(false);
      },
    });
  }
}
