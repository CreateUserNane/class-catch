import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEvent } from '@angular/common/http';
import { Observable, Subject, filter, map, of, switchMap, take, tap, timeout, timer } from 'rxjs';
import { ClassJoinRequest, SchoolClass } from '../models/class';
import { Lesson } from '../models/lesson';
import { LessonFile } from '../models/lesson-file';
import { AiSummary } from '../models/ai-summary';
import { User } from '../models/user';
import { ClassAnnouncement } from '../models/class-announcement';
import { LessonIssueReport } from '../models/lesson-issue-report';
import { Assignment, Paginated, TaskProgressStatus } from '../models/assignment';
import { environment } from '../../environments/environment';
import { ToastService } from '../shared/toast/toast.service';
import { AuthService } from './auth.service';

@Injectable({
  providedIn: 'root',
})
export class ClassService {
  private readonly apiUrl = environment.apiUrl;
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly classListChangedSubject = new Subject<void>();
  readonly classListChanges = this.classListChangedSubject.asObservable();

  constructor(private readonly http: HttpClient) {}

  getWorkspace(): Observable<{ classes: SchoolClass[]; lessons: Lesson[] }> {
    return this.http.get<{ classes: SchoolClass[]; lessons: Lesson[] }>(`${this.apiUrl}/workspace`, {
      headers: this.authHeaders(),
    });
  }

  getClasses(includeArchived = false): Observable<SchoolClass[]> {
    return this.http.get<SchoolClass[]>(`${this.apiUrl}/classes`, {
      params: includeArchived ? { include_archived: 'true' } : {},
      headers: this.authHeaders(),
    });
  }

  getClass(classId: number): Observable<SchoolClass> {
    return this.http.get<SchoolClass>(`${this.apiUrl}/classes/${classId}`, {
      headers: this.authHeaders(),
    });
  }

  getAnnouncements(classId: number): Observable<ClassAnnouncement[]> {
    return this.http.get<ClassAnnouncement[]>(`${this.apiUrl}/classes/${classId}/announcements`, { headers: this.authHeaders() });
  }

  createAnnouncement(classId: number, message: string): Observable<ClassAnnouncement> {
    return this.http.post<ClassAnnouncement>(`${this.apiUrl}/classes/${classId}/announcements`, { message }, { headers: this.authHeaders() });
  }

  getIssueReports(classId: number): Observable<LessonIssueReport[]> {
    return this.http.get<LessonIssueReport[]>(`${this.apiUrl}/classes/${classId}/issue-reports`, { headers: this.authHeaders() });
  }

  reportLessonIssue(lessonId: number, message: string): Observable<LessonIssueReport> {
    return this.http.post<LessonIssueReport>(`${this.apiUrl}/lessons/${lessonId}/issue-reports`, { message }, { headers: this.authHeaders() });
  }

  getJoinedClasses(): Observable<SchoolClass[]> {
    return this.http.get<SchoolClass[]>(`${this.apiUrl}/classes/joined`, {
      headers: this.authHeaders(),
    });
  }

  getClassMembers(classId: number): Observable<User[]> {
    return this.http.get<User[]>(`${this.apiUrl}/classes/${classId}/students`, {
      headers: this.authHeaders(),
    });
  }

  assignRepresentative(classId: number, studentId: number): Observable<SchoolClass> {
    return this.http.put<SchoolClass>(
      `${this.apiUrl}/classes/${classId}/representative`,
      { student_id: studentId },
      { headers: this.authHeaders() },
    );
  }

  removeRepresentative(classId: number): Observable<SchoolClass> {
    return this.http.delete<SchoolClass>(`${this.apiUrl}/classes/${classId}/representative`, {
      headers: this.authHeaders(),
    });
  }

  createClass(payload: { name: string; subject?: string; description?: string }): Observable<SchoolClass> {
    return this.http.post<SchoolClass>(`${this.apiUrl}/classes`, payload, {
      headers: this.authHeaders(),
    }).pipe(tap(() => this.classListChangedSubject.next()));
  }

  updateClass(classId: number, payload: Partial<{ name: string; subject: string | null; description: string | null; is_archived: boolean }>): Observable<SchoolClass> {
    return this.http.put<SchoolClass>(`${this.apiUrl}/classes/${classId}`, payload, { headers: this.authHeaders() })
      .pipe(tap(() => this.classListChangedSubject.next()));
  }

  getAssignments(filters: Record<string, string | number> = {}): Observable<Paginated<Assignment>> {
    return this.http.get<Paginated<Assignment>>(`${this.apiUrl}/assignments`, {
      headers: this.authHeaders(), params: filters,
    });
  }

  createAssignment(classId: number, payload: { title: string; instructions: string; due_at?: string | null; lesson_id?: number | null }): Observable<Assignment> {
    return this.http.post<Assignment>(`${this.apiUrl}/classes/${classId}/assignments`, payload, { headers: this.authHeaders() });
  }

  updateAssignment(id: number, payload: Partial<{ title: string; instructions: string; due_at: string | null; lesson_id: number | null }>): Observable<Assignment> {
    return this.http.put<Assignment>(`${this.apiUrl}/assignments/${id}`, payload, { headers: this.authHeaders() });
  }

  deleteAssignment(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/assignments/${id}`, { headers: this.authHeaders() });
  }

  updateAssignmentProgress(id: number, status: TaskProgressStatus): Observable<{ status: TaskProgressStatus; deadline_status: string }> {
    return this.http.put<{ status: TaskProgressStatus; deadline_status: string }>(`${this.apiUrl}/assignments/${id}/progress`, { status }, { headers: this.authHeaders() });
  }

  reportMissedDate(classId: number, missedDate: string): Observable<{ recap: Lesson | null; message: string | null }> {
    return this.http.post<{ recap: Lesson | null; message: string | null }>(`${this.apiUrl}/missed-dates`, { class_id: classId, missed_date: missedDate }, { headers: this.authHeaders() });
  }

  getRecaps(filters: Record<string, string | number> = {}): Observable<Paginated<Lesson>> {
    return this.http.get<Paginated<Lesson>>(`${this.apiUrl}/recaps`, { headers: this.authHeaders(), params: filters });
  }

  submitEvaluation(payload: { consented: boolean; responses: Record<string, number>; comments?: string }): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.apiUrl}/system-evaluation`, payload, { headers: this.authHeaders() });
  }

  getMyEvaluation(): Observable<{ submitted: boolean; responses: Record<string, number> | null; comments: string | null; submitted_at: string | null }> {
    return this.http.get<{ submitted: boolean; responses: Record<string, number> | null; comments: string | null; submitted_at: string | null }>(`${this.apiUrl}/system-evaluation/mine`, { headers: this.authHeaders() });
  }

  updateEvaluation(payload: { consented: boolean; responses: Record<string, number>; comments?: string }): Observable<{ message: string }> {
    return this.http.put<{ message: string }>(`${this.apiUrl}/system-evaluation`, payload, { headers: this.authHeaders() });
  }

  getEvaluationResults(): Observable<Record<string, unknown>> {
    return this.http.get<Record<string, unknown>>(`${this.apiUrl}/system-evaluation/results`, { headers: this.authHeaders() });
  }

  exportEvaluationResults(): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/system-evaluation/export`, { headers: this.authHeaders(), responseType: 'blob' });
  }

  joinClass(code: string): Observable<{ message: string; status: 'pending' }> {
    return this.http.post<{ message: string; status: 'pending' }>(
      `${this.apiUrl}/classes/join`,
      { code },
      { headers: this.authHeaders() },
    );
  }

  getJoinRequests(classId: number): Observable<ClassJoinRequest[]> {
    return this.http.get<ClassJoinRequest[]>(`${this.apiUrl}/classes/${classId}/join-requests`, {
      headers: this.authHeaders(),
    });
  }

  approveJoinRequest(classId: number, membershipId: number): Observable<ClassJoinRequest> {
    return this.http.post<ClassJoinRequest>(
      `${this.apiUrl}/classes/${classId}/join-requests/${membershipId}/approve`,
      {},
      { headers: this.authHeaders() },
    );
  }

  rejectJoinRequest(classId: number, membershipId: number): Observable<ClassJoinRequest> {
    return this.http.post<ClassJoinRequest>(
      `${this.apiUrl}/classes/${classId}/join-requests/${membershipId}/reject`,
      {},
      { headers: this.authHeaders() },
    );
  }

  getLessons(classId: number): Observable<Lesson[]> {
    return this.http.get<Lesson[]>(`${this.apiUrl}/classes/${classId}/lessons`, {
      headers: this.authHeaders(),
    });
  }

  createLesson(classId: number, payload: { title: string; description?: string; session_date: string; instructions: string; published?: boolean }): Observable<Lesson> {
    return this.http.post<Lesson>(`${this.apiUrl}/classes/${classId}/lessons`, payload, {
      headers: this.authHeaders(),
    });
  }

  updateLesson(lessonId: number, payload: { title: string; description?: string | null; session_date?: string | null; instructions?: string | null; published?: boolean }): Observable<Lesson> {
    return this.http.put<Lesson>(`${this.apiUrl}/lessons/${lessonId}`, payload, {
      headers: this.authHeaders(),
    });
  }

  deleteLesson(lessonId: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/lessons/${lessonId}`, {
      headers: this.authHeaders(),
    });
  }

  getLesson(lessonId: number): Observable<Lesson> {
    return this.http.get<Lesson>(`${this.apiUrl}/lessons/${lessonId}`, {
      headers: this.authHeaders(),
    });
  }

  getLessonFiles(lessonId: number): Observable<LessonFile[]> {
    return this.http.get<LessonFile[]>(`${this.apiUrl}/lessons/${lessonId}/files`, {
      headers: this.authHeaders(),
    });
  }

  getLessonFileContent(fileId: number): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/lesson-files/${fileId}/content`, {
      headers: this.authHeaders(),
      responseType: 'blob',
    });
  }

  downloadLessonFile(fileId: number, fileName: string): void {
    this.getLessonFileContent(fileId).subscribe({
      next: (blob) => {
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = fileName;
        link.hidden = true;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
      },
      error: () => this.toast.error('Could not download this file. Please refresh and try again.'),
    });
  }

  uploadMaterial(lessonId: number, file: File): Observable<LessonFile> {
    const formData = new FormData();
    formData.append('file', file);

    return this.http.post<LessonFile>(`${this.apiUrl}/lessons/${lessonId}/files`, formData, {
      headers: this.authHeaders(),
    });
  }

  uploadMaterialWithProgress(lessonId: number, file: File): Observable<HttpEvent<LessonFile>> {
    const formData = new FormData();
    formData.append('file', file);

    return this.http.post<LessonFile>(`${this.apiUrl}/lessons/${lessonId}/files`, formData, {
      headers: this.authHeaders(),
      observe: 'events',
      reportProgress: true,
    });
  }

  uploadPhoto(lessonId: number, file: File): Observable<LessonFile> {
    const formData = new FormData();
    formData.append('file', file);

    return this.http.post<LessonFile>(`${this.apiUrl}/lessons/${lessonId}/photos`, formData, {
      headers: this.authHeaders(),
    });
  }

  uploadPhotoWithProgress(lessonId: number, file: File): Observable<HttpEvent<LessonFile>> {
    const formData = new FormData();
    formData.append('file', file);

    return this.http.post<LessonFile>(`${this.apiUrl}/lessons/${lessonId}/photos`, formData, {
      headers: this.authHeaders(),
      observe: 'events',
      reportProgress: true,
    });
  }

  deleteFile(lessonFileId: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/lesson-files/${lessonFileId}`, {
      headers: this.authHeaders(),
    });
  }

  moderatePhoto(lessonFileId: number, status: 'approved' | 'rejected'): Observable<LessonFile> {
    return this.http.patch<LessonFile>(
      `${this.apiUrl}/lesson-files/${lessonFileId}/moderation`,
      { status },
      { headers: this.authHeaders() },
    );
  }

  getSummary(lessonId: number): Observable<AiSummary> {
    return this.http.get<AiSummary>(`${this.apiUrl}/lessons/${lessonId}/summary`, {
      headers: this.authHeaders(),
    });
  }

  generateSummary(lessonId: number): Observable<AiSummary> {
    return this.startAiGeneration(`${this.apiUrl}/lessons/${lessonId}/summary`);
  }

  getExplanation(lessonFileId: number): Observable<AiSummary> {
    return this.http.get<AiSummary>(`${this.apiUrl}/lesson-files/${lessonFileId}/explanation`, {
      headers: this.authHeaders(),
    });
  }

  generateExplanation(lessonFileId: number): Observable<AiSummary> {
    return this.startAiGeneration(`${this.apiUrl}/lesson-files/${lessonFileId}/explanation`);
  }

  private startAiGeneration(url: string): Observable<AiSummary> {
    return this.http.post<AiGenerationState>(url, {}, { headers: this.authHeaders() }).pipe(
      switchMap((initial) => {
        if (initial.status === 'completed' || initial.status === 'failed') {
          return of(initial);
        }

        return timer(1000, 1000).pipe(
          switchMap(() => this.http.get<AiGenerationState>(`${this.apiUrl}/ai-generations/${initial.id}`, {
            headers: this.authHeaders(),
          })),
          filter((state) => state.status === 'completed' || state.status === 'failed'),
          take(1),
          timeout({ each: 180_000 }),
        );
      }),
      map((state) => {
        if (state.status === 'completed' && state.result) {
          return state.result;
        }

        throw new Error(state.message || 'AI generation failed. Please try again.');
      }),
    );
  }

  private authHeaders(): Record<string, string> {
    const token = this.auth.getToken();

    return token ? { Authorization: `Bearer ${token}` } : {};
  }
}

interface AiGenerationState {
  id: number;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  message: string | null;
  result: AiSummary | null;
}
