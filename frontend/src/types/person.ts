export type PersonStatus = 'Active' | 'Inactive';

export interface Person {
  id: number;
  person_code: string;
  full_name: string;
  mobile_number: string | null;
  address: string | null;
  registration_date: string;
  status: PersonStatus;
  created_at: string;
  updated_at: string;
}

export interface PersonPayload {
  full_name: string;
  mobile_number?: string;
  address?: string;
  status: PersonStatus;
  person_code?: string;
}

export interface PersonStats {
  total_marked: number;
  present_count: number;
  absent_count: number;
  attendance_percentage: number;
}
