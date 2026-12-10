import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { ClassService } from '../../services/class.service';
import { AiSummary } from '../../models/ai-summary';
import { Lesson } from '../../models/lesson';
import { LessonFile } from '../../models/lesson-file';
import { AppShell } from '../../shared/shell/shell';
import { FileSizePipe } from '../../shared/pipes/file-size';
import { MarkdownPipe } from '../../shared/pipes/markdown';
import { ToastService } from '../../shared/toast/toast.service';
import { UploadPhotoModal } from '../../shared/upload-photo-modal/upload-photo-modal';
import { classAccentToken } from '../../shared/class-accent';
import { RecentLessonsService } from '../../services/recent-lessons.service';
import { RealtimeService } from '../../services/realtime.service';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-lesson-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, AppShell, FileSizePipe, MarkdownPipe, UploadPhotoModal, FormsModule],
  templateUrl: './lesson-page.html',
  styleUrl: './lesson-page.css',
})
export class LessonPage implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly classService = inject(ClassService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);
  private readonly recentLessons = inject(RecentLessonsService);
  private readonly route = inject(ActivatedRoute);
  private readonly realtime = inject(RealtimeService);
  private realtimeSubscription = new Subscription();
  private watchedClassId: number | null = null;

  protected readonly user = this.authService.user;
  protected readonly classAccent = classAccentToken;

  protected readonly lesson = signal<Lesson | null>(null);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal('');
  protected readonly lessonRefreshError = signal('');
  protected readonly personalNote = signal('');
  protected readonly noteSaved = signal(false);
  protected readonly issueMessage = signal('');
  protected readonly sendingIssue = signal(false);

  protected readonly generatingSummary = signal(false);
  protected readonly summaryError = signal('');

  protected readonly explanations = signal<Record<number, AiSummary>>({});
  protected readonly generatingExplanationId = signal<number | null>(null);
  protected readonly explanationErrorId = signal<number | null>(null);
  protected readonly explanationErrorMessage = signal('');
  protected readonly moderatingPhotoId = signal<number | null>(null);
  protected readonly photoModerationErrorId = signal<number | null>(null);
  protected readonly deletingPhotoId = signal<number | null>(null);
  protected readonly photoPendingDelete = signal<LessonFile | null>(null);
  protected readonly photoDeleteErrorId = signal<number | null>(null);
  protected readonly materialPendingDelete = signal<LessonFile | null>(null);
  protected readonly deletingMaterialId = signal<number | null>(null);
  protected readonly materialDeleteErrorId = signal<number | null>(null);

  protected readonly uploadModalOpen = signal(false);
  protected readonly uploadingMaterial = signal(false);
  protected readonly materialUploadProgress = signal(0);
  protected readonly materialUploadConfirmationOpen = signal(false);
  protected readonly pendingPowerPoint = signal<{ file: File; lessonId: number } | null>(null);
  protected readonly newlyApprovedPhotoId = signal<number | null>(null);
  protected readonly materialUploadError = signal('');
  protected readonly photoPreviews = signal<Record<number, string>>({});

  protected readonly shellRole = computed(() => this.user()?.role ?? 'student');

  protected readonly className = computed(() => this.lesson()?.school_class?.name ?? '');
  protected readonly teacher = computed(() => this.lesson()?.teacher ?? null);
  protected readonly description = computed(() => this.lesson()?.description ?? '');
  protected readonly lessonTitle = computed(() => this.lesson()?.title ?? '');
  protected readonly createdAt = computed(() => this.lesson()?.created_at ?? '');
  protected readonly summary = computed(() => this.lesson()?.summary ?? null);

  protected readonly materials = computed(() =>
    (this.lesson()?.files ?? []).filter((file) => file.type === 'material'),
  );
  protected readonly photos = computed(() =>
    (this.lesson()?.files ?? []).filter((file) => file.type === 'photo'),
  );

  protected readonly canGenerateSummary = computed(() => {
    const lesson = this.lesson();
    const user = this.user();

    return !!lesson && !!user && user.role === 'teacher' && lesson.teacher_id === user.id;
  });

  protected readonly canModeratePhotos = computed(() => {
    const lesson = this.lesson();
    const user = this.user();

    return !!lesson && !!user && user.role === 'teacher' && lesson.teacher_id === user.id;
  });

  protected canDeletePhoto(file: LessonFile): boolean {
    const lesson = this.lesson();
    const user = this.user();
    if (!lesson || !user || file.type !== 'photo') return false;
    if (user.role === 'teacher' && Number(lesson.teacher_id) === Number(user.id)) return true;
    const representativeId = lesson.school_class?.representative_id ?? lesson.school_class?.representative?.id;
    return user.role === 'student'
      && Number(representativeId) === Number(user.id)
      && Number(file.uploaded_by) === Number(user.id);
  }

  protected readonly canUploadPhoto = computed(() => {
    const lesson = this.lesson();
    const user = this.user();

    if (!lesson || !user) {
      return false;
    }

    const isTeacher = user.role === 'teacher' && Number(lesson.teacher_id) === Number(user.id);
    const representativeId = lesson.school_class?.representative_id ?? lesson.school_class?.representative?.id;
    const isRepresentative = user.role === 'student' && Number(representativeId) === Number(user.id);

    return isTeacher || isRepresentative;
  });

  protected readonly canGenerateExplanation = computed(() => {
    const lesson = this.lesson();
    const user = this.user();
    if (!lesson || !user) return false;
    if (user.role === 'teacher') return Number(lesson.teacher_id) === Number(user.id);
    const representativeId = lesson.school_class?.representative_id ?? lesson.school_class?.representative?.id;
    return user.role === 'student' && Number(representativeId) === Number(user.id);
  });

  protected readonly lessonId = computed(() => this.lesson()?.id ?? null);

  protected savePersonalNote(): void {
    const lessonId = this.lessonId();
    const userId = this.user()?.id;
    if (!lessonId || !userId) return;
    try {
      localStorage.setItem(`classcatch_lesson_note_${userId}_${lessonId}`, this.personalNote());
      this.noteSaved.set(true);
    } catch {
      this.noteSaved.set(false);
      this.toast.error('Could not save your note in this browser.');
    }
  }

  protected reportIssue(): void {
    const lessonId = this.lessonId();
    const message = this.issueMessage().trim();
    if (!lessonId || !message || this.sendingIssue()) return;
    this.sendingIssue.set(true);
    this.classService.reportLessonIssue(lessonId, message).subscribe({
      next: () => { this.sendingIssue.set(false); this.issueMessage.set(''); this.toast.show('Your report was sent to the class teacher.'); },
      error: (error) => { this.sendingIssue.set(false); this.toast.error(error?.error?.message || 'Could not send your report.'); },
    });
  }

  ngOnInit(): void {
    const subscription = this.route.paramMap.subscribe((params) => {
      const id = Number(params.get('id'));

      this.realtimeSubscription.unsubscribe();
      this.watchedClassId = null;
      if (!Number.isInteger(id) || id <= 0) {
        this.loading.set(false);
        this.errorMessage.set('This lesson link is invalid.');
        return;
      }

      this.loadLesson(id);
    });

    this.destroyRef.onDestroy(() => {
      subscription.unsubscribe();
      this.realtimeSubscription.unsubscribe();
      Object.values(this.photoPreviews()).forEach((url) => URL.revokeObjectURL(url));
    });
  }

  protected backToClass(): void {
    const lesson = this.lesson();
    const role = this.user()?.role;

    if (lesson?.school_class) {
      const classId = lesson.school_class.id;

      if (classId) {
        this.router.navigate(role === 'teacher' ? ['/classes', classId] : ['/student/classes', classId]);
        return;
      }
    }

    this.router.navigate(['/dashboard/teacher']);
  }

  protected backToClassLink(): string[] {
    const lesson = this.lesson();
    const classId = lesson?.school_class?.id;

    if (classId && this.user()?.role === 'teacher') {
      return ['/classes', String(classId)];
    }

    if (classId) {
      return ['/student/classes', String(classId)];
    }

    return ['/dashboard/teacher'];
  }

  protected formatDate(value: string | null | undefined): string {
    if (!value) {
      return '—';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return '—';
    }

    return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  protected materialIcon(name: string): string {
    const lower = name.toLowerCase();

    if (lower.endsWith('.pdf')) {
      return 'picture_as_pdf';
    }

    if (lower.endsWith('.ppt') || lower.endsWith('.pptx')) {
      return 'slideshow';
    }

    if (lower.endsWith('.doc') || lower.endsWith('.docx')) {
      return 'description';
    }

    return 'insert_drive_file';
  }

  protected generateSummary(): void {
    const lessonId = this.lessonId();

    if (!lessonId) {
      return;
    }

    this.generatingSummary.set(true);
    this.summaryError.set('');

    this.classService.generateSummary(lessonId).subscribe({
      next: (summary) => {
        if (this.lessonId() !== lessonId) return;
        this.generatingSummary.set(false);
        this.lesson.update((current) => (current ? { ...current, summary } : current));
        this.toast.show('AI lesson summary generated successfully.');
      },
      error: (error) => {
        if (this.lessonId() !== lessonId) return;
        this.generatingSummary.set(false);
        const message = this.aiErrorMessage(error, 'lesson summary');
        this.summaryError.set(message);
        this.toast.error(message);
      },
    });
  }

  protected generateExplanation(file: LessonFile): void {
    const fileId = file.id;

    if (this.generatingExplanationId() === fileId) {
      return;
    }

    this.generatingExplanationId.set(fileId);
    this.explanationErrorId.set(null);
    this.explanationErrorMessage.set('');

    this.classService.generateExplanation(fileId).subscribe({
      next: (explanation) => {
        this.explanations.update((current) => ({ ...current, [fileId]: explanation }));
        this.generatingExplanationId.set(null);
        this.toast.show('AI explanation generated successfully.');
      },
      error: (error) => {
        this.generatingExplanationId.set(null);
        this.explanationErrorId.set(fileId);
        const message = this.aiErrorMessage(error, 'photo explanation');
        this.explanationErrorMessage.set(message);
        this.toast.error(message);
      },
    });
  }

  private aiErrorMessage(error: { status?: number; message?: string; error?: { message?: string } }, task: string): string {
    const serverMessage = error?.error?.message?.trim();
    const rawMessage = serverMessage || error?.message?.trim() || '';
    const networkFailure = error?.status === 0 || /failed to fetch|network(error| request failed)?|timed? ?out|connection (was )?(lost|interrupted)/i.test(rawMessage);
    const providerUnavailable = /high demand|temporar|unavailable|service request failed|resource[_ ]exhausted|overloaded|(?:^|\D)503(?:\D|$)/i.test(rawMessage);

    if (networkFailure) {
      return 'The connection seems slow or interrupted. Check your internet connection and try again.';
    }

    if (providerUnavailable) {
      return 'The AI service is busy right now. Please wait a moment, then try again.';
    }

    return rawMessage || `We couldn’t generate the ${task}. Please try again in a moment.`;
  }

  protected moderatePhoto(file: LessonFile, status: 'approved' | 'rejected'): void {
    if (!this.canModeratePhotos() || this.moderatingPhotoId() !== null) {
      return;
    }

    this.moderatingPhotoId.set(file.id);
    this.photoModerationErrorId.set(null);
    this.classService.moderatePhoto(file.id, status).subscribe({
      next: (updatedFile) => {
        this.moderatingPhotoId.set(null);
        this.newlyApprovedPhotoId.set(status === 'approved' ? updatedFile.id : null);
        this.lesson.update((current) => current
          ? { ...current, files: (current.files ?? []).map((item) => item.id === updatedFile.id ? updatedFile : item) }
          : current);
        this.toast.show(status === 'approved'
          ? 'Photo approved and published. Regenerate the lesson summary to include it.'
          : 'Photo rejected. It is hidden from the class.');
      },
      error: (error) => {
        this.moderatingPhotoId.set(null);
        this.photoModerationErrorId.set(file.id);
        this.toast.show(error?.error?.message || 'Could not update the photo review.');
      },
    });
  }

  protected deletePhoto(file: LessonFile): void {
    if (!this.canDeletePhoto(file) || this.deletingPhotoId() !== null) {
      return;
    }

    this.photoPendingDelete.set(file);
  }

  protected cancelPhotoDelete(): void {
    this.photoPendingDelete.set(null);
  }

  protected confirmPhotoDelete(): void {
    const file = this.photoPendingDelete();
    if (!file || this.deletingPhotoId() !== null) {
      return;
    }

    this.photoPendingDelete.set(null);
    this.deletingPhotoId.set(file.id);
    this.photoDeleteErrorId.set(null);
    this.classService.deleteFile(file.id).subscribe({
      next: () => {
        this.deletingPhotoId.set(null);
        this.lesson.update((current) => current
          ? { ...current, files: (current.files ?? []).filter((item) => item.id !== file.id) }
          : current);
        this.explanations.update((current) => {
          const next = { ...current };
          delete next[file.id];
          return next;
        });
        this.toast.show('Photo removed from the lesson.');
      },
      error: (error) => {
        this.deletingPhotoId.set(null);
        this.photoDeleteErrorId.set(file.id);
        this.toast.show(error?.error?.message || 'Could not delete this photo.');
      },
    });
  }

  protected deleteMaterial(file: LessonFile): void {
    if (!this.canGenerateSummary() || file.type !== 'material' || this.deletingMaterialId() !== null) return;
    this.materialPendingDelete.set(file);
    this.materialDeleteErrorId.set(null);
  }

  protected cancelMaterialDelete(): void {
    this.materialPendingDelete.set(null);
  }

  protected confirmMaterialDelete(): void {
    const file = this.materialPendingDelete();
    if (!file || this.deletingMaterialId() !== null) return;
    this.materialPendingDelete.set(null);
    this.deletingMaterialId.set(file.id);
    this.materialDeleteErrorId.set(null);
    this.classService.deleteFile(file.id).subscribe({
      next: () => {
        this.deletingMaterialId.set(null);
        this.lesson.update((current) => current
          ? { ...current, files: (current.files ?? []).filter((item) => item.id !== file.id) }
          : current);
        this.toast.show('Material removed from the lesson.');
      },
      error: (error) => {
        this.deletingMaterialId.set(null);
        this.materialDeleteErrorId.set(file.id);
        this.toast.show(error?.error?.message || 'Could not delete this material.');
      },
    });
  }

  protected explanationFor(file: LessonFile): AiSummary | null {
    return this.explanations()[file.id] ?? null;
  }

  protected openFile(file: LessonFile): void {
    this.classService.downloadLessonFile(file.id, file.original_name);
  }

  protected photoPreview(fileId: number): string | null {
    return this.photoPreviews()[fileId] ?? null;
  }

  protected openUploadModal(): void {
    this.uploadModalOpen.set(true);
  }

  protected uploadPowerPoint(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';

    if (!file) {
      return;
    }

    if (!/\.pptx?$/i.test(file.name)) {
      this.pendingPowerPoint.set(null);
      this.materialUploadConfirmationOpen.set(false);
      this.materialUploadError.set('Choose a PowerPoint file (.ppt or .pptx).');
      return;
    }

    const lessonId = this.lessonId();
    if (!lessonId) {
      return;
    }

    this.materialUploadError.set('');
    this.pendingPowerPoint.set({ file, lessonId });
    this.materialUploadConfirmationOpen.set(true);
  }

  protected cancelPowerPointUpload(): void {
    this.materialUploadConfirmationOpen.set(false);
    this.pendingPowerPoint.set(null);
  }

  protected confirmPowerPointUpload(): void {
    const pending = this.pendingPowerPoint();
    const lessonId = this.lessonId();

    if (!pending || pending.lessonId !== lessonId || !lessonId || this.uploadingMaterial()) {
      this.cancelPowerPointUpload();
      return;
    }

    this.materialUploadConfirmationOpen.set(false);
    this.pendingPowerPoint.set(null);
    this.uploadingMaterial.set(true);
    this.materialUploadProgress.set(0);
    this.materialUploadError.set('');
    this.classService.uploadMaterialWithProgress(lessonId, pending.file).subscribe({
      next: (event) => {
        if (event.type === HttpEventType.UploadProgress && event.total) {
          this.materialUploadProgress.set(Math.round((event.loaded / event.total) * 100));
        } else if (event.type === HttpEventType.Response && event.body) {
          this.materialUploadProgress.set(100);
          this.uploadingMaterial.set(false);
          this.toast.show('PowerPoint uploaded to lesson materials.');
          this.loadLesson(lessonId);
        }
      },
      error: (error) => {
        this.uploadingMaterial.set(false);
        this.materialUploadError.set(error?.error?.message || 'Could not upload the PowerPoint.');
      },
    });
  }

  protected closeUploadModal(): void {
    this.uploadModalOpen.set(false);
  }

  protected onPhotoUploaded(): void {
    this.uploadModalOpen.set(false);

    const lessonId = this.lessonId();

    if (lessonId) {
      this.loadLesson(lessonId);
    }
  }

  private loadLesson(lessonId: number, silentRefresh = false): void {
    this.lessonRefreshError.set('');
    if (this.lesson()?.id !== lessonId) {
      this.generatingSummary.set(false);
      this.summaryError.set('');
    }
    const pendingPowerPoint = this.pendingPowerPoint();
    if (pendingPowerPoint && pendingPowerPoint.lessonId !== lessonId) {
      this.cancelPowerPointUpload();
    }

    if (!silentRefresh) {
      this.loading.set(true);
      this.errorMessage.set('');
    }

    this.classService.getLesson(lessonId).subscribe({
      next: (lesson) => {
        if (Number(this.route.snapshot.paramMap.get('id')) !== lessonId) {
          return;
        }

        Object.values(this.photoPreviews()).forEach((url) => URL.revokeObjectURL(url));
        this.photoPreviews.set({});
        this.lesson.set(lesson);
        this.lessonRefreshError.set('');
        if (this.user()?.role === 'student') {
          try {
            this.personalNote.set(localStorage.getItem(`classcatch_lesson_note_${this.user()?.id}_${lesson.id}`) ?? '');
          } catch {
            this.personalNote.set('');
          }
        }
        if (this.watchedClassId !== lesson.class_id) {
          this.realtimeSubscription.unsubscribe();
          this.watchedClassId = lesson.class_id;
          this.realtimeSubscription = this.realtime.watchClass(lesson.class_id)
            .subscribe(() => this.loadLesson(lessonId, true));
        }
        const user = this.user();
        if (user?.role === 'student') {
          this.recentLessons.record(lesson.id, user.id);
        }
        if (!silentRefresh) this.loading.set(false);

        this.loadExplanations(lesson);
        (lesson.files ?? []).filter((file) => file.type === 'photo').forEach((file) => {
          this.classService.getLessonFileContent(file.id).subscribe({
            next: (blob) => {
              const preview = URL.createObjectURL(blob);
              this.photoPreviews.update((current) => ({ ...current, [file.id]: preview }));
            },
          });
        });
      },
      error: (error) => {
        if (Number(this.route.snapshot.paramMap.get('id')) !== lessonId) {
          return;
        }

        if (silentRefresh) {
          this.lessonRefreshError.set('Could not check for lesson updates. Showing the last loaded version.');
        } else {
          this.loading.set(false);
          this.errorMessage.set(error?.error?.message || 'Could not load this lesson.');
        }
      },
    });
  }

  private loadExplanations(lesson: Lesson): void {
    const photoFiles = (lesson.files ?? []).filter((file) => file.type === 'photo' && file.status === 'approved');

    photoFiles.forEach((file) => {
      this.classService.getExplanation(file.id).subscribe({
        next: (explanation) => {
          this.explanations.update((current) => ({ ...current, [file.id]: explanation }));
        },
        error: () => {
          // No explanation yet — the class teacher can generate one.
        },
      });
    });
  }
}
