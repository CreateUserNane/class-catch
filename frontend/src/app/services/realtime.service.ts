import { Injectable } from '@angular/core';
import { EMPTY, Observable, auditTime, map, merge, share, timer } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private readonly classPolls = new Map<number, Observable<void>>();

  watchClass(classId: number): Observable<void> {
    let updates = this.classPolls.get(classId);
    if (!updates) {
      updates = timer(60_000, 60_000).pipe(map(() => undefined), share());
      this.classPolls.set(classId, updates);
    }

    return updates;
  }

  watchClasses(classIds: number[]): Observable<void> {
    if (classIds.length === 0) {
      return EMPTY;
    }

    return merge(...classIds.map((classId) => this.watchClass(classId))).pipe(auditTime(250));
  }
}
