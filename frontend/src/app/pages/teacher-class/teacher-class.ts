import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, catchError, forkJoin, of } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { ClassService } from '../../services/class.service';
import { LessonFile } from '../../models/lesson-file';
import { Lesson } from '../../models/lesson';
import { Assignment } from '../../models/assignment';
import { ClassJoinRequest, SchoolClass } from '../../models/class';
import { User } from '../../models/user';
import { AppShell } from '../../shared/shell/shell';
import { InitialsPipe } from '../../shared/pipes/initials';
import { FileSizePipe } from '../../shared/pipes/file-size';
import { ToastService } from '../../shared/toast/toast.service';
import { classAccentToken } from '../../shared/class-accent';
import { copyText } from '../../shared/copy-text';
import { RealtimeService } from '../../services/realtime.service';
import { Subscription } from 'rxjs';
import { ClassAnnouncement } from '../../models/class-announcement';
import { LessonIssueReport } from '../../models/lesson-issue-report';

interface TeacherLessonView {
  lesson: Lesson;
  materials: LessonFile[];
  photos: LessonFile[];
}

@Component({
  selector: 'app-teacher-class',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ReactiveFormsModule, RouterLink, AppShell, InitialsPipe, FileSizePipe, DatePipe],
  templateUrl: './teacher-class.html',
  styleUrl: './teacher-class.css',
})
export class TeacherClass implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly classService = inject(ClassService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly realtime = inject(RealtimeService);
  private realtimeSubscription = new Subscription();

  protected readonly user = this.authService.user;
  protected readonly classAccent = classAccentToken;
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal('');
  protected readonly refreshError = signal('');
  protected readonly assignmentsLoadError = signal('');
  protected readonly lessonsLoadError = signal('');

  protected readonly schoolClass = signal<SchoolClass | null>(null);
  protected readonly lessons = signal<TeacherLessonView[]>([]);
  protected readonly assignments = signal<Assignment[]>([]);
  protected readonly assignmentSearch = signal('');
  protected readonly assignmentPage = signal(1);
  protected readonly assignmentPageSize = 5;
  protected readonly filteredAssignments = computed(() => {
    const search = this.assignmentSearch().trim().toLowerCase();
    return this.assignments().filter((assignment) => {
      const matchesSearch = !search || `${assignment.title} ${assignment.instructions}`.toLowerCase().includes(search);
      return matchesSearch;
    });
  });
  protected readonly assignmentLastPage = computed(() => Math.max(1, Math.ceil(this.filteredAssignments().length / this.assignmentPageSize)));
  protected readonly visibleAssignments = computed(() => {
    const start = (this.assignmentPage() - 1) * this.assignmentPageSize;
    return this.filteredAssignments().slice(start, start + this.assignmentPageSize);
  });
  protected readonly assignmentPendingDelete = signal<Assignment | null>(null);
  protected readonly deletingAssignment = signal(false);
  protected readonly editingAssignmentId = signal<number | null>(null);
  protected readonly savingAssignment = signal(false);
  protected readonly students = signal<User[]>([]);
  protected readonly joinRequests = signal<ClassJoinRequest[]>([]);
  protected readonly approvingRequestId = signal<number | null>(null);
  protected readonly joinRequestError = signal('');
  protected readonly announcements = signal<ClassAnnouncement[]>([]);
  protected readonly announcementMessage = signal('');
  protected readonly publishingAnnouncement = signal(false);
  protected readonly issueReports = signal<LessonIssueReport[]>([]);

  protected readonly activeTab = signal<'lessons' | 'students'>('lessons');
  protected readonly searchTerm = signal('');

  protected readonly lessonModalOpen = signal(false);
  protected readonly classEditOpen = signal(false);
  protected readonly savingClass = signal(false);
  protected readonly editingLessonId = signal<number | null>(null);
  protected readonly creatingLesson = signal(false);
  protected readonly stagedUploadInProgress = signal(false);
  protected readonly stagedUploadProgress = signal(0);
  protected readonly lessonError = signal('');
  protected readonly selectedMaterialFile = signal<File | null>(null);
  protected readonly pendingMaterialFile = signal<File | null>(null);
  protected readonly uploadError = signal('');

  protected readonly deleteLessonView = signal<TeacherLessonView | null>(null);
  protected readonly deletingLesson = signal(false);
  protected readonly materialPendingDelete = signal<LessonFile | null>(null);
  protected readonly deletingMaterial = signal(false);
  protected readonly materialDeleteError = signal('');

  protected readonly assignTargetId = signal<number | null>(null);
  protected readonly assigningRepresentative = signal(false);
  protected readonly representativeMessage = signal('');
  protected readonly removeRepresentativeOpen = signal(false);
  protected readonly removingRepresentative = signal(false);

  protected readonly studentCount = computed(() => this.students().length);
  protected readonly pendingRequestCount = computed(() => this.joinRequests().length);
  protected readonly assignTarget = computed(() =>
    this.students().find((student) => student.id === this.assignTargetId()) ?? null,
  );
  protected readonly representative = computed(() => this.schoolClass()?.representative ?? null);

  protected readonly filteredStudents = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const students = this.students();

    if (!term) {
      return students;
    }

    return students.filter((student) => `${student.name} ${student.email}`.toLowerCase().includes(term));
  });

  protected readonly form = this.formBuilder.group({
    title: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    description: ['', [Validators.maxLength(2000)]],
    session_date: ['', Validators.required],
    instructions: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(10000)]],
    published: [true],
  });

  protected readonly assignmentForm = this.formBuilder.group({
    title: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    instructions: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(10000)]],
    due_date: [''],
    lesson_id: [''],
  });
  protected readonly minAssignmentDueDate = this.formatLocalDate(new Date());
  protected readonly classForm = this.formBuilder.group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    subject: ['', [Validators.maxLength(100)]],
    description: ['', [Validators.maxLength(1000)]],
  });

  protected className(): string {
    return this.schoolClass()?.name ?? 'Class';
  }

  protected classCode(): string {
    return this.schoolClass()?.code ?? '';
  }

  protected publishAnnouncement(): void {
    const classId = this.schoolClass()?.id;
    const message = this.announcementMessage().trim();
    if (!classId || !message || this.publishingAnnouncement()) return;
    this.publishingAnnouncement.set(true);
    this.classService.createAnnouncement(classId, message).subscribe({
      next: (announcement) => { this.announcements.update((items) => [announcement, ...items]); this.announcementMessage.set(''); this.publishingAnnouncement.set(false); this.toast.show('Class announcement posted.'); },
      error: (error) => { this.publishingAnnouncement.set(false); this.toast.error(error?.error?.message || 'Could not post the announcement.'); },
    });
  }

  protected openClassEdit(): void {
    const item = this.schoolClass();
    if (!item) return;
    this.classForm.setValue({ name: item.name, subject: item.subject ?? '', description: item.description ?? '' });
    this.classEditOpen.set(true);
  }

  protected saveClassDetails(): void {
    const item = this.schoolClass();
    if (!item || this.classForm.invalid) { this.classForm.markAllAsTouched(); return; }
    this.savingClass.set(true);
    const value = this.classForm.getRawValue();
    this.classService.updateClass(item.id, { name: value.name ?? '', subject: value.subject || null, description: value.description || null }).subscribe({
      next: (updated) => { this.schoolClass.set(updated); this.classEditOpen.set(false); this.savingClass.set(false); this.toast.show('Class details updated.'); },
      error: (err) => { this.savingClass.set(false); this.toast.show(err?.error?.message || 'Could not update class details.'); },
    });
  }

  protected teacherName(): string {
    return this.schoolClass()?.teacher?.name ?? this.user()?.name ?? 'Teacher';
  }

  protected openFileUrl(file: LessonFile): void {
    this.classService.downloadLessonFile(file.id, file.original_name);
  }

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

  protected setActiveTab(tab: 'lessons' | 'students'): void {
    this.activeTab.set(tab);
  }

  protected changeRepresentative(): void {
    this.activeTab.set('students');
    setTimeout(() => document.getElementById('roster')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }

  protected copyCode(code: string): void {
    void copyText(code).then((copied) => this.toast.show(copied ? `Class code ${code} copied!` : `Class code: ${code}`));
  }

  protected approveJoinRequest(joinRequest: ClassJoinRequest): void {
    const classId = this.schoolClass()?.id;
    if (!classId || this.approvingRequestId() !== null) {
      return;
    }

    this.approvingRequestId.set(joinRequest.id);
    this.joinRequestError.set('');
    this.classService.approveJoinRequest(classId, joinRequest.id).subscribe({
      next: () => {
        this.approvingRequestId.set(null);
        this.toast.show(`${joinRequest.student.name} has been added to the class.`);
        this.loadClass(classId);
      },
      error: (error) => {
        this.approvingRequestId.set(null);
        this.joinRequestError.set(error?.error?.message || 'Could not approve this request.');
      },
    });
  }

  protected rejectJoinRequest(joinRequest: ClassJoinRequest): void {
    const classId = this.schoolClass()?.id;
    if (!classId || this.approvingRequestId() !== null) return;

    this.approvingRequestId.set(joinRequest.id);
    this.joinRequestError.set('');
    this.classService.rejectJoinRequest(classId, joinRequest.id).subscribe({
      next: () => {
        this.approvingRequestId.set(null);
        this.toast.show(`${joinRequest.student.name}'s request was rejected.`);
        this.loadClass(classId);
      },
      error: (error) => {
        this.approvingRequestId.set(null);
        this.joinRequestError.set(error?.error?.message || 'Could not reject this request.');
      },
    });
  }

  protected viewLesson(lessonId: number): void {
    this.router.navigate(['/lessons', lessonId]);
  }

  protected materialIcon(name: string): string {
    const lower = name.toLowerCase();

    if (lower.endsWith('.pdf')) {
      return 'picture_as_pdf';
    }

    if (lower.endsWith('.ppt') || lower.endsWith('.pptx')) {
      return 'slideshow';
    }

    return 'description';
  }

  /* ---------- Lesson modal ---------- */

  protected openLessonModalCreate(): void {
    this.form.controls.session_date.setValidators(Validators.required);
    this.form.controls.instructions.setValidators([Validators.required, Validators.pattern(/\S/), Validators.maxLength(10000)]);
    this.form.controls.session_date.updateValueAndValidity();
    this.form.controls.instructions.updateValueAndValidity();
    this.form.reset();
    this.form.controls.published.setValue(true);
    this.selectedMaterialFile.set(null);
    this.pendingMaterialFile.set(null);
    this.uploadError.set('');
    this.lessonError.set('');
    this.editingLessonId.set(null);
    this.lessonModalOpen.set(true);
  }

  protected saveAssignment(): void {
    const classId = this.schoolClass()?.id;
    if (!classId || this.assignmentForm.invalid || this.savingAssignment()) {
      this.assignmentForm.markAllAsTouched();
      return;
    }
    this.savingAssignment.set(true);
    const value = this.assignmentForm.getRawValue();
    const payload = {
      title: value.title ?? '', instructions: value.instructions ?? '',
      due_at: value.due_date || null,
      lesson_id: value.lesson_id ? Number(value.lesson_id) : null,
    };
    const request = this.editingAssignmentId()
      ? this.classService.updateAssignment(this.editingAssignmentId()!, payload)
      : this.classService.createAssignment(classId, payload);
    request.subscribe({
      next: () => { this.savingAssignment.set(false); this.editingAssignmentId.set(null); this.assignmentForm.reset(); this.assignmentPage.set(1); this.loadAssignments(classId); this.toast.show('Assignment saved.'); },
      error: (err) => { this.savingAssignment.set(false); this.toast.show(err?.error?.message || 'Could not save assignment.'); },
    });
  }

  private formatLocalDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  protected editAssignment(assignment: Assignment): void {
    this.editingAssignmentId.set(assignment.id);
    this.assignmentForm.setValue({ title: assignment.title, instructions: assignment.instructions, due_date: assignment.due_at?.slice(0, 10) ?? '', lesson_id: assignment.lesson_id ? String(assignment.lesson_id) : '' });
  }

  protected removeAssignment(assignment: Assignment): void {
    this.assignmentPendingDelete.set(assignment);
  }

  protected moveAssignmentPage(delta: number): void {
    this.assignmentPage.set(Math.max(1, Math.min(this.assignmentLastPage(), this.assignmentPage() + delta)));
  }

  protected cancelAssignmentDelete(): void {
    if (!this.deletingAssignment()) this.assignmentPendingDelete.set(null);
  }

  protected confirmDeleteAssignment(): void {
    const assignment = this.assignmentPendingDelete();
    if (!assignment || this.deletingAssignment()) return;
    this.deletingAssignment.set(true);
    this.classService.deleteAssignment(assignment.id).subscribe({
      next: () => {
        this.assignments.update((items) => items.filter((item) => item.id !== assignment.id));
        this.assignmentPage.set(Math.min(this.assignmentPage(), this.assignmentLastPage()));
        this.deletingAssignment.set(false);
        this.assignmentPendingDelete.set(null);
        this.toast.show('Assignment deleted.');
      },
      error: (err) => {
        this.deletingAssignment.set(false);
        this.toast.show(err?.error?.message || 'Could not delete assignment.');
      },
    });
  }

  protected openLessonModalEdit(view: TeacherLessonView): void {
    if (!view.lesson.session_date) {
      this.form.controls.session_date.clearValidators();
    } else {
      this.form.controls.session_date.setValidators(Validators.required);
    }
    if (!view.lesson.instructions) {
      this.form.controls.instructions.clearValidators();
    } else {
      this.form.controls.instructions.setValidators([Validators.required, Validators.pattern(/\S/), Validators.maxLength(10000)]);
    }
    this.form.controls.session_date.updateValueAndValidity();
    this.form.controls.instructions.updateValueAndValidity();
    this.form.setValue({
      title: view.lesson.title,
      description: view.lesson.description ?? '',
      session_date: view.lesson.session_date ?? '',
      instructions: view.lesson.instructions ?? '',
      published: Boolean(view.lesson.published_at),
    });
    this.selectedMaterialFile.set(null);
    this.pendingMaterialFile.set(null);
    this.uploadError.set('');
    this.lessonError.set('');
    this.editingLessonId.set(view.lesson.id);
    this.lessonModalOpen.set(true);
  }

  protected duplicateLesson(view: TeacherLessonView): void {
    const schoolClass = this.schoolClass();
    if (!schoolClass || this.creatingLesson()) return;

    this.creatingLesson.set(true);
    this.classService.createLesson(schoolClass.id, {
      title: `${view.lesson.title} (copy)`,
      description: view.lesson.description ?? '',
      session_date: view.lesson.session_date ?? this.formatLocalDate(new Date()),
      instructions: view.lesson.instructions ?? '',
      published: false,
    }).subscribe({
      next: () => {
        this.creatingLesson.set(false);
        this.toast.show('Lesson copied as a draft. Add its materials before publishing.');
        this.loadClass(schoolClass.id);
      },
      error: (error) => {
        this.creatingLesson.set(false);
        this.toast.error(error?.error?.message || 'Could not copy this lesson.');
      },
    });
  }

  protected closeLessonModal(): void {
    if (this.creatingLesson()) return;
    this.lessonModalOpen.set(false);
    this.editingLessonId.set(null);
    this.creatingLesson.set(false);
    this.stagedUploadInProgress.set(false);
    this.stagedUploadProgress.set(0);
    this.selectedMaterialFile.set(null);
    this.pendingMaterialFile.set(null);
  }

  protected onSelectMaterialFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.pendingMaterialFile.set(input.files?.[0] ?? null);
    input.value = '';
  }

  protected confirmMaterialFile(): void {
    const file = this.pendingMaterialFile();
    if (!file) return;
    this.selectedMaterialFile.set(file);
    this.pendingMaterialFile.set(null);
    this.uploadError.set('');
  }

  protected cancelMaterialConfirmation(): void {
    this.pendingMaterialFile.set(null);
  }

  protected openMaterialFileInput(): void {
    document.getElementById('materialFile')?.click();
  }

  protected removeMaterial(file: LessonFile): void {
    this.materialPendingDelete.set(file);
    this.materialDeleteError.set('');
  }

  protected cancelMaterialDelete(): void {
    if (!this.deletingMaterial()) this.materialPendingDelete.set(null);
  }

  protected confirmRemoveMaterial(): void {
    const file = this.materialPendingDelete();
    if (!file || this.deletingMaterial()) return;
    this.deletingMaterial.set(true);
    this.materialDeleteError.set('');
    this.classService.deleteFile(file.id).subscribe({
      next: () => {
        this.deletingMaterial.set(false);
        this.materialPendingDelete.set(null);
        this.toast.show(`"${file.original_name}" deleted from the lesson.`);
        this.refreshLessons();
      },
      error: (error) => {
        this.deletingMaterial.set(false);
        this.materialDeleteError.set(error?.error?.message || 'Could not delete this material.');
      },
    });
  }

  protected submitLesson(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const classId = this.schoolClass()?.id;
    if (!classId) {
      return;
    }

    this.creatingLesson.set(true);
    this.lessonError.set('');

    const value = this.form.getRawValue();
    const payload = {
      title: value.title ?? '',
      description: value.description ?? '',
      session_date: value.session_date ?? '',
      instructions: value.instructions ?? '',
      published: Boolean(value.published),
    };
    const stagedFile = this.selectedMaterialFile();

    const save$ = this.editingLessonId() !== null
      ? this.classService.updateLesson(this.editingLessonId() as number, payload)
      : this.classService.createLesson(classId, payload);

    const finalize = (lessonId: number): void => {
      if (stagedFile) {
        this.stagedUploadInProgress.set(true);
        this.stagedUploadProgress.set(0);
        this.classService.uploadMaterialWithProgress(lessonId, stagedFile).subscribe({
          next: (event) => {
            if (event.type === HttpEventType.UploadProgress && event.total) {
              this.stagedUploadProgress.set(Math.round((event.loaded / event.total) * 100));
            } else if (event.type === HttpEventType.Response) {
              this.stagedUploadProgress.set(100);
              this.stagedUploadInProgress.set(false);
              this.finishLessonSave();
            }
          },
          error: (error) => {
            this.editingLessonId.set(lessonId);
            this.creatingLesson.set(false);
            this.stagedUploadInProgress.set(false);
            this.uploadError.set(error?.error?.message || 'Lesson saved, but the file could not be uploaded.');
            this.refreshLessons();
            this.toast.show('Lesson saved — the material upload failed.');
          },
        });
        return;
      }

      this.finishLessonSave();
    };

    save$.subscribe({
      next: (lesson) => finalize(lesson.id),
      error: (error) => {
        this.creatingLesson.set(false);
        this.lessonError.set(error?.error?.message || 'Could not save the lesson.');
      },
    });
  }

  private finishLessonSave(): void {
    this.creatingLesson.set(false);
    this.stagedUploadInProgress.set(false);
    this.closeLessonModal();
    this.toast.show('Lesson saved successfully.');
    this.refreshLessons();
  }

  /* ---------- Delete lesson ---------- */

  protected openDeleteModal(view: TeacherLessonView): void {
    this.deleteLessonView.set(view);
  }

  protected closeDeleteModal(): void {
    this.deleteLessonView.set(null);
  }

  protected confirmDeleteLesson(): void {
    const view = this.deleteLessonView();
    if (!view) {
      return;
    }

    this.deletingLesson.set(true);

    this.classService.deleteLesson(view.lesson.id).subscribe({
      next: () => {
        this.deletingLesson.set(false);
        this.lessons.update((lessons) => lessons.filter((item) => item.lesson.id !== view.lesson.id));
        this.closeDeleteModal();
        this.toast.show('Lesson deleted successfully.');
      },
      error: (error) => {
        this.deletingLesson.set(false);
        this.toast.show(error?.error?.message || 'Could not delete the lesson.');
      },
    });
  }

  /* ---------- Representative ---------- */

  protected openAssignModal(student: User): void {
    if (student.id === this.representative()?.id) {
      return;
    }

    this.representativeMessage.set('');
    this.assignTargetId.set(student.id);
  }

  protected closeAssignModal(): void {
    this.assignTargetId.set(null);
  }

  protected confirmAssignment(): void {
    const classId = this.schoolClass()?.id;
    const studentId = this.assignTargetId();

    if (!classId || !studentId) {
      return;
    }

    this.assigningRepresentative.set(true);
    this.representativeMessage.set('');

    this.classService.assignRepresentative(classId, studentId).subscribe({
      next: (schoolClass) => {
        this.schoolClass.set(schoolClass);
        this.assigningRepresentative.set(false);
        this.closeAssignModal();
        this.toast.show(`${schoolClass.representative?.name ?? 'Student'} is now the assigned Student Representative.`);
      },
      error: (error) => {
        this.assigningRepresentative.set(false);
        this.representativeMessage.set(
          error?.error?.errors?.student_id?.[0] || error?.error?.message || 'Could not assign the representative.',
        );
      },
    });
  }

  protected confirmRemoveRepresentative(): void {
    const classId = this.schoolClass()?.id;
    if (!classId || this.removingRepresentative()) return;

    this.removingRepresentative.set(true);
    this.classService.removeRepresentative(classId).subscribe({
      next: (schoolClass) => {
        this.schoolClass.set(schoolClass);
        this.removingRepresentative.set(false);
        this.removeRepresentativeOpen.set(false);
        this.toast.show('Class representative removed.');
      },
      error: (error) => {
        this.removingRepresentative.set(false);
        this.toast.show(error?.error?.message || 'Could not remove the class representative.');
      },
    });
  }

  /* ---------- Loading ---------- */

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
      students: loadOptional(this.classService.getClassMembers(classId), 'students', []),
      joinRequests: loadOptional(this.classService.getJoinRequests(classId), 'join requests', []),
      announcements: loadOptional(this.classService.getAnnouncements(classId), 'announcements', []),
      issueReports: loadOptional(this.classService.getIssueReports(classId), 'issue reports', []),
    }).subscribe({
      next: ({ schoolClass, students, joinRequests, announcements, issueReports }) => {
        if (Number(this.route.snapshot.paramMap.get('id')) !== classId) {
          return;
        }

        this.schoolClass.set(schoolClass);
        this.students.set(students);
        this.joinRequests.set(joinRequests);
        this.announcements.set(announcements);
        this.issueReports.set(issueReports);
        this.refreshError.set(failedSections.length
          ? `Could not load ${failedSections.join(', ')}. Other class details are shown.`
          : '');
        this.loading.set(false);
        this.refreshLessons();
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

  private refreshLessons(): void {
    const classId = this.schoolClass()?.id;

    if (!classId) {
      return;
    }

    this.lessonsLoadError.set('');

    this.classService.getLessons(classId).subscribe({
      next: (lessons) => {
        if (Number(this.route.snapshot.paramMap.get('id')) !== classId) return;
        this.lessons.set(
          lessons.map((lesson) => ({
            lesson,
            materials: (lesson.files ?? []).filter((file) => file.type === 'material'),
            photos: (lesson.files ?? []).filter((file) => file.type === 'photo'),
          })),
        );
      },
      error: () => {
        if (Number(this.route.snapshot.paramMap.get('id')) === classId) {
          this.lessonsLoadError.set('Could not load lessons. Try refreshing the class page.');
        }
      },
    });
    this.loadAssignments(classId);
  }

  private loadAssignments(classId: number): void {
    this.assignmentsLoadError.set('');
    this.classService.getAssignments({ class_id: classId, per_page: 100, page: 1 }).subscribe({
      next: (result) => {
        if (Number(this.route.snapshot.paramMap.get('id')) !== classId) return;
        if (result.last_page <= 1) {
          this.assignments.set(result.data);
          this.assignmentsLoadError.set('');
          return;
        }
        forkJoin(Array.from({ length: result.last_page - 1 }, (_, index) =>
          this.classService.getAssignments({ class_id: classId, per_page: 100, page: index + 2 }),
        )).subscribe({
          next: (pages) => {
            if (Number(this.route.snapshot.paramMap.get('id')) === classId) {
              this.assignments.set([...result.data, ...pages.flatMap((page) => page.data)]);
              this.assignmentsLoadError.set('');
            }
          },
          error: () => {
            if (Number(this.route.snapshot.paramMap.get('id')) === classId) {
              this.assignmentsLoadError.set('Could not load all class assignments. Try refreshing the class page.');
              this.toast.show('Could not load class assignments.');
            }
          },
        });
      },
      error: () => {
        if (Number(this.route.snapshot.paramMap.get('id')) === classId) {
          this.assignmentsLoadError.set('Could not load class assignments. Try refreshing the class page.');
          this.toast.show('Could not load class assignments.');
        }
      },
    });
  }
}
