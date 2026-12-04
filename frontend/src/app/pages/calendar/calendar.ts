import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, of, switchMap, map } from 'rxjs';
import { AppShell } from '../../shared/shell/shell';
import { AuthService } from '../../services/auth.service';
import { ClassService } from '../../services/class.service';
import { SchoolClass } from '../../models/class';
import { Lesson } from '../../models/lesson';

interface CalendarEvent { id: string; title: string; date: string; kind: 'lesson' | 'assignment'; detail: string; lessonId?: number; }

@Component({
  selector: 'app-calendar', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppShell, DatePipe, RouterLink], templateUrl: './calendar.html', styleUrl: './calendar.css',
})
export class CalendarPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly api = inject(ClassService);
  protected readonly role = this.auth.user;
  protected readonly events = signal<CalendarEvent[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  ngOnInit(): void {
    const classes$ = this.role()?.role === 'teacher' ? this.api.getClasses() : this.api.getJoinedClasses();
    classes$.pipe(
      map((classes) => classes.filter((item) => this.role()?.role === 'teacher' || item.membership_status === 'approved')),
      switchMap((classes) => {
        const lessons$ = classes.length
          ? forkJoin(classes.map((schoolClass) => this.api.getLessons(schoolClass.id).pipe(map((lessons) => lessons.map((lesson) => ({ lesson, schoolClass })))))).pipe(map((groups) => groups.flat()))
          : of([] as { lesson: Lesson; schoolClass: SchoolClass }[]);
        return forkJoin({ lessons: lessons$, assignments: this.api.getAssignments({ page: 1 }) });
      }),
    ).subscribe({
      next: ({ lessons, assignments }) => {
        const lessonEvents = lessons.filter(({ lesson }) => !!lesson.session_date).map(({ lesson, schoolClass }) => ({
          id: `lesson-${lesson.id}`, title: lesson.title, date: lesson.session_date!, kind: 'lesson' as const,
          detail: schoolClass.subject || schoolClass.name, lessonId: lesson.id,
        }));
        const assignmentEvents = assignments.data.filter((assignment) => !!assignment.due_at).map((assignment) => ({
          id: `assignment-${assignment.id}`, title: assignment.title, date: assignment.due_at!, kind: 'assignment' as const,
          detail: assignment.school_class?.subject || assignment.school_class?.name || 'Assignment',
        }));
        this.events.set([...lessonEvents, ...assignmentEvents].sort((a, b) => a.date.localeCompare(b.date)));
        this.loading.set(false);
      },
      error: () => { this.error.set('Could not load your calendar. Please refresh and try again.'); this.loading.set(false); },
    });
  }
}
