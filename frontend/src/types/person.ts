export type PersonStatus = 'Active' | 'Inactive';

export interface Person {
  id: string;
  person_code: string;
  member_code?: string;
  full_name: string;
  mobile_number: string | null;
  address: string | null;
  registration_date: string;
  status: PersonStatus;
  deleted_at?: string | null;
  recent_absences_count?: number;
  created_at: string;
  updated_at: string;
}

export interface PersonPayload {
  full_name: string;
  mobile_number?: string;
  address?: string;
  registration_date?: string;
  status: PersonStatus;
  person_code?: string;
}

export interface PersonStats {
  total_marked: number;
  present_count: number;
  absent_count: number;
  attendance_percentage: number;
}

export interface PersonStatusHistory {
  id: string;
  person_id: string;
  previous_status: PersonStatus | null;
  new_status: PersonStatus;
  reason: string;
  trigger_type: 'AUTOMATIC' | 'MANUAL';
  changed_by: number | null;
  changed_by_username?: string | null;
  changed_at: string;
}
