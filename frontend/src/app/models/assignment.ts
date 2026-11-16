export type TaskProgressStatus = 'not_started' | 'in_progress' | 'completed';
export type DeadlineStatus = 'due_soon' | 'overdue' | 'completed' | 'upcoming' | 'no_due_date';

export interface Assignment {
  id: number;
  class_id: number;
  lesson_id: number | null;
  title: string;
  instructions: string;
  due_at: string | null;
  status: TaskProgressStatus | null;
  deadline_status: DeadlineStatus | null;
  school_class?: { id: number; name: string; subject: string | null };
  lesson?: { id: number; title: string; session_date: string | null } | null;
}

export interface Paginated<T> {
  data: T[];
  current_page: number;
  last_page: number;
  total: number;
}
