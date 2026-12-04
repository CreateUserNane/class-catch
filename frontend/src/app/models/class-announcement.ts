export interface ClassAnnouncement {
  id: number;
  class_id: number;
  teacher_id: number;
  message: string;
  created_at: string;
  teacher?: { id: number; name: string };
}
