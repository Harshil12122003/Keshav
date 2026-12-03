export type AttendanceStatus = 'Present' | 'Absent';
export type TodayAttendanceStatus = AttendanceStatus | 'Not Marked';

export interface TodayAttendanceSummary {
  total_registered: number;
  total_active: number;
  total_inactive?: number;
  present_count: number;
  absent_count: number;
  remaining_count: number;
  attendance_percentage: number;
}

export interface TodayAttendanceRow {
  person_id: string;
  person_code: string;
  member_code?: string;
  full_name: string;
  mobile_number: string | null;
  attendance_id: number | null;
  attendance_status: TodayAttendanceStatus;
  marked_at: string | null;
  updated_at: string | null;
}

export interface AttendanceRecord {
  id: number;
  person_id: string;
  person_code: string;
  member_code?: string;
  full_name: string;
  person_status?: string;
  event_id: string;
  event_name: string;
  event_date?: string;
  start_time?: string | null;
  event_status?: string;
  session_id: number;
  session_name: string;
  attendance_date: string;
  status: AttendanceStatus;
  marked_at: string;
  updated_at: string;
  marked_by: number;
  marked_by_username?: string;
  audit_count?: number;
}

export interface AttendanceAuditLog {
  id: number;
  attendance_id: number;
  previous_status: AttendanceStatus | null;
  new_status: AttendanceStatus;
  changed_by: number;
  changed_by_username: string;
  changed_at: string;
  change_reason: string | null;
}

export type TopPeriod = '1m' | '3m' | '6m' | 'all';

export interface TopMember {
  person_id: string;
  person_code: string;
  full_name: string;
  present_count: number;
  total_marked: number;
  attendance_percentage: number;
  on_time_count?: number;
  avg_delay_minutes?: number | null;
  punctuality_label?: string;
}
