import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { ClassJoinRequest, SchoolClass } from '../models/class';
import { Lesson } from '../models/lesson';
import { ClassService } from './class.service';

export interface TeacherLessonEntry {
  lesson: Lesson;
  schoolClass: SchoolClass;
}

export interface TeacherJoinRequestEntry {
  request: ClassJoinRequest;
  schoolClass: SchoolClass;
}

export interface TeacherWorkspaceData {
  classes: SchoolClass[];
  lessons: TeacherLessonEntry[];
  joinRequests: TeacherJoinRequestEntry[];
  warnings: string[];
}

@Injectable({ providedIn: 'root' })
export class TeacherWorkspaceService {
  private readonly classService = inject(ClassService);

  load(): Observable<TeacherWorkspaceData> {
    return this.classService.getClasses().pipe(
      switchMap((classes) => {
        if (classes.length === 0) return of({ classes, lessons: [], joinRequests: [], warnings: [] });

        const warnings: string[] = [];

        return forkJoin(classes.map((schoolClass) => forkJoin({
          lessons: this.classService.getLessons(schoolClass.id).pipe(
            map((lessons) => lessons.map((lesson) => ({ lesson, schoolClass }))),
            catchError(() => {
              warnings.push(`Lessons from ${schoolClass.name}`);
              return of([] as TeacherLessonEntry[]);
            }),
          ),
          requests: this.classService.getJoinRequests(schoolClass.id).pipe(
            map((requests) => requests.map((request) => ({ request, schoolClass }))),
            catchError(() => {
              warnings.push(`Join requests from ${schoolClass.name}`);
              return of([] as TeacherJoinRequestEntry[]);
            }),
          ),
        }))).pipe(
          map((groups) => ({
            classes,
            lessons: groups.flatMap((group) => group.lessons),
            joinRequests: groups.flatMap((group) => group.requests),
            warnings,
          })),
        );
      }),
    );
  }
}
