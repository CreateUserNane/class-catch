export interface User {
  id: number;
  name: string;
  email: string;
  role: 'teacher' | 'student';
  can_view_evaluation_results?: boolean;
}
