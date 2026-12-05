import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { SchoolClass } from '../models/class';
import { Lesson } from '../models/lesson';
import { ClassService } from './class.service';

export interface StudentLessonEntry {
  lesson: Lesson;
  schoolClass: SchoolClass;
}

export interface StudentWorkspaceData {
  classes: SchoolClass[];
  lessons: StudentLessonEntry[];
  warnings: string[];
}

@Injectable({ providedIn: 'root' })
export class StudentWorkspaceService {
  private readonly classService = inject(ClassService);

  load(): Observable<StudentWorkspaceData> {
    return this.loadWorkspace();
  }

  private loadWorkspace(): Observable<StudentWorkspaceData> {
    return this.classService.getJoinedClasses().pipe(
      switchMap((classes) => {
        const approvedClasses = classes.filter((schoolClass) => schoolClass.membership_status === 'approved');
        if (approvedClasses.length === 0) {
          return of({ classes, lessons: [] as StudentLessonEntry[], warnings: [] });
        }

        const warnings: string[] = [];
        return forkJoin(approvedClasses.map((schoolClass) =>
          this.classService.getLessons(schoolClass.id).pipe(
            map((lessons) => lessons.map((lesson) => ({ lesson, schoolClass }))),
            catchError(() => {
              warnings.push(`Lessons from ${schoolClass.name}`);
              return of([] as StudentLessonEntry[]);
            }),
          ),
        )).pipe(map((groups) => ({ classes, lessons: groups.flat(), warnings })));
      }),
    );
  }
}
