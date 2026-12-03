import {
  AttendanceAuditLog,
  AttendanceRecord,
  AttendanceStatus,
  TodayAttendanceRow,
  TodayAttendanceSummary,
  TopMember,
  TopPeriod,
} from '../types/attendance';
import { SabhaEvent } from '../types/event';
import { Person, PersonStats } from '../types/person';
import { apiRequest } from './api';

export interface TodayAttendanceResponse {
  date: string;
  event: SabhaEvent | null;
  session: { id: number; session_name: string } | null;
  summary: TodayAttendanceSummary;
  records: TodayAttendanceRow[];
  top_period?: TopPeriod;
  top_members: TopMember[];
}

export interface EventAttendanceResponse {
  event: SabhaEvent;
  summary: {
    total_eligible: number;
    present_count: number;
    absent_count: number;
    unmarked_count: number;
    attendance_percentage: number;
  };
  records: TodayAttendanceRow[];
}

export const attendanceService = {
  getToday: (params?: { date?: string; eventId?: string; topPeriod?: TopPeriod }) => {
    const qs = new URLSearchParams();
    if (params?.date) qs.set('date', params.date);
    if (params?.eventId) qs.set('eventId', params.eventId);
    if (params?.topPeriod) qs.set('topPeriod', params.topPeriod);
    const query = qs.toString();
    return apiRequest<TodayAttendanceResponse>(`/api/attendance/today${query ? `?${query}` : ''}`);
  },

  getByEvent: (eventId: string) =>
    apiRequest<EventAttendanceResponse>(`/api/attendance/event/${eventId}`),

  list: (params?: {
    eventId?: string;
    date?: string;
    startDate?: string;
    endDate?: string;
    sessionId?: number;
    personId?: string;
    status?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.eventId) qs.set('eventId', params.eventId);
    if (params?.date) qs.set('date', params.date);
    if (params?.startDate) qs.set('startDate', params.startDate);
    if (params?.endDate) qs.set('endDate', params.endDate);
    if (params?.sessionId) qs.set('sessionId', String(params.sessionId));
    if (params?.personId) qs.set('personId', params.personId);
    if (params?.status && params.status !== 'All') qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    const query = qs.toString();
    return apiRequest<{ records: AttendanceRecord[] }>(
      `/api/attendance${query ? `?${query}` : ''}`
    );
  },

  mark: (payload: {
    person_id: string;
    event_id: string;
    status: AttendanceStatus;
    change_reason?: string;
  }) =>
    apiRequest<{
      record: AttendanceRecord;
      updated: boolean;
      auto_deactivated?: boolean;
      auto_deactivated_codes?: string[];
    }>('/api/attendance', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  update: (id: number, payload: { status: AttendanceStatus; change_reason: string }) =>
    apiRequest<{
      record: AttendanceRecord;
      auto_deactivated?: boolean;
      auto_deactivated_codes?: string[];
      reconciliation_notes?: Array<{ person_code: string; note: string }>;
    }>(`/api/attendance/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  bulkMark: (payload: {
    person_ids: string[];
    event_id: string;
    status: AttendanceStatus;
    change_reason?: string;
  }) =>
    apiRequest<{ message: string; inserted: number; updated: number; skipped?: number }>(
      '/api/attendance/bulk',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getPersonHistory: (personId: string) =>
    apiRequest<{
      person: Person;
      stats: PersonStats;
      records: AttendanceRecord[];
    }>(`/api/attendance/member/${personId}`),

  getAuditLogs: (attendanceId: number) =>
    apiRequest<{ logs: AttendanceAuditLog[] }>(`/api/attendance/${attendanceId}/audit`),
};
