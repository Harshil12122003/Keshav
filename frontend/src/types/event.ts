export type SabhaEventStatus = 'Scheduled' | 'In Progress' | 'Completed' | 'Cancelled';

export interface SabhaEvent {
  id: string;
  session_id: number;
  session_name: string;
  event_name: string;
  event_date: string;
  start_time: string | null;
  end_time: string | null;
  timezone: string;
  status: SabhaEventStatus;
  counts_for_absence: boolean;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  completed_by: number | null;
  completed_by_username?: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  present_count?: number;
  absent_count?: number;
  eligible_count?: number;
}

export interface SabhaEventPayload {
  session_id: number;
  event_name: string;
  event_date: string;
  start_time?: string | null;
  end_time?: string | null;
  counts_for_absence?: boolean;
}

export interface EventAuditLog {
  id: string;
  event_id: string;
  action: string;
  previous_status: string | null;
  new_status: string | null;
  changed_by: number;
  changed_by_username: string;
  changed_at: string;
  reason: string | null;
  metadata?: Record<string, unknown> | null;
}
