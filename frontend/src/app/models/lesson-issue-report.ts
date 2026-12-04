export interface LessonIssueReport {
  id: number;
  lesson_id: number;
  class_id: number;
  student_id: number;
  message: string;
  created_at: string;
  student?: { id: number; name: string };
  lesson?: { id: number; title: string };
}
