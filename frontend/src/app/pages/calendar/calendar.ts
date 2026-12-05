import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { EMPTY, expand, forkJoin, of, reduce, switchMap, map } from 'rxjs';
import { AppShell } from '../../shared/shell/shell';
import { AuthService } from '../../services/auth.service';
import { ClassService } from '../../services/class.service';
import { SchoolClass } from '../../models/class';
import { Lesson } from '../../models/lesson';
import { NotificationCenterService } from '../../services/notification-center.service';
import { NotificationPreferencesService } from '../../services/notification-preferences.service';
import { Assignment } from '../../models/assignment';

interface CalendarEvent { id: string; title: string; date: string; displayDate: Date; classId: number; kind: 'lesson' | 'assignment'; detail: string; lessonId?: number; }

@Component({
  selector: 'app-calendar', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppShell, DatePipe, RouterLink], templateUrl: './calendar.html', styleUrl: './calendar.css',
})
export class CalendarPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly api = inject(ClassService);
  private readonly notifications = inject(NotificationCenterService);
  private readonly notificationPreferences = inject(NotificationPreferencesService);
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
        const assignments$ = this.api.getAssignments({ page: 1 }).pipe(
          expand((page) => page.current_page < page.last_page
            ? this.api.getAssignments({ page: page.current_page + 1 })
            : EMPTY),
          reduce((all, page) => [...all, ...page.data], [] as Assignment[]),
        );
        return forkJoin({ lessons: lessons$, assignments: assignments$ });
      }),
    ).subscribe({
      next: ({ lessons, assignments }) => {
        const lessonEvents = lessons.filter(({ lesson }) => !!lesson.session_date).map(({ lesson, schoolClass }) => ({
          id: `lesson-${lesson.id}`, title: lesson.title, date: lesson.session_date!, displayDate: this.toDisplayDate(lesson.session_date!), classId: schoolClass.id, kind: 'lesson' as const,
          detail: schoolClass.subject || schoolClass.name, lessonId: lesson.id,
        }));
        const assignmentEvents = assignments.filter((assignment) => !!assignment.due_at).map((assignment) => ({
          id: `assignment-${assignment.id}`, title: assignment.title, date: assignment.due_at!, displayDate: this.toDisplayDate(assignment.due_at!), classId: assignment.class_id, kind: 'assignment' as const,
          detail: assignment.school_class?.subject || assignment.school_class?.name || 'Assignment',
        }));
        if (this.role()?.role === 'student' && this.notificationPreferences.get().assignmentReminders) {
          const today = new Date(); today.setHours(0, 0, 0, 0);
          for (const assignment of assignments) {
            if (!assignment.due_at || assignment.status === 'completed') continue;
            const dueDate = new Date(assignment.due_at); dueDate.setHours(0, 0, 0, 0);
            const daysUntilDue = Math.round((dueDate.getTime() - today.getTime()) / 86_400_000);
            if (daysUntilDue > 3) continue;
            const timing = daysUntilDue < 0 ? 'is overdue' : daysUntilDue === 0 ? 'is due today' : daysUntilDue === 1 ? 'is due tomorrow' : `is due in ${daysUntilDue} days`;
            this.notifications.add({ id: `deadline-${assignment.id}-${assignment.due_at.slice(0, 10)}`, title: 'Assignment deadline', message: `${assignment.title} ${timing}.` });
          }
        }
        this.events.set([...lessonEvents, ...assignmentEvents]
          .filter((event) => this.isInNextSevenDays(event.displayDate))
          .sort((a, b) => a.displayDate.getTime() - b.displayDate.getTime()));
        this.loading.set(false);
      },
      error: () => { this.error.set('Could not load your calendar. Please refresh and try again.'); this.loading.set(false); },
    });
  }

  private toDisplayDate(value: string): Date {
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (dateOnly) {
      return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 12);
    }

    return new Date(value);
  }

  private isInNextSevenDays(date: Date): boolean {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);

    return date >= start && date < end;
  }
}
