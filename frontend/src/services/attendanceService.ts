import {
  AttendanceAuditLog,
  AttendanceRecord,
  AttendanceStatus,
  TodayAttendanceRow,
  TodayAttendanceSummary,
  TopMember,
  TopPeriod,
} from '../types/attendance';
import { Person, PersonStats } from '../types/person';
import { Session } from '../types/session';
import { apiRequest } from './api';

export interface TodayAttendanceResponse {
  date: string;
  session: Session | null;
  summary: TodayAttendanceSummary;
  records: TodayAttendanceRow[];
  top_period?: TopPeriod;
  top_members: TopMember[];
}

export const attendanceService = {
  getToday: (params?: { date?: string; sessionId?: number; topPeriod?: TopPeriod }) => {
    const qs = new URLSearchParams();
    if (params?.date) qs.set('date', params.date);
    if (params?.sessionId) qs.set('sessionId', String(params.sessionId));
    if (params?.topPeriod) qs.set('topPeriod', params.topPeriod);
    const query = qs.toString();
    return apiRequest<TodayAttendanceResponse>(`/api/attendance/today${query ? `?${query}` : ''}`);
  },

  list: (params?: {
    date?: string;
    startDate?: string;
    endDate?: string;
    sessionId?: number;
    personId?: number;
    status?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.date) qs.set('date', params.date);
    if (params?.startDate) qs.set('startDate', params.startDate);
    if (params?.endDate) qs.set('endDate', params.endDate);
    if (params?.sessionId) qs.set('sessionId', String(params.sessionId));
    if (params?.personId) qs.set('personId', String(params.personId));
    if (params?.status && params.status !== 'All') qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    const query = qs.toString();
    return apiRequest<{ records: AttendanceRecord[] }>(
      `/api/attendance${query ? `?${query}` : ''}`
    );
  },

  mark: (payload: {
    person_id: number;
    session_id: number;
    attendance_date: string;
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

  update: (id: number, payload: { status: AttendanceStatus; change_reason?: string }) =>
    apiRequest<{ record: AttendanceRecord }>(`/api/attendance/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  bulkMark: (payload: {
    person_ids: number[];
    session_id: number;
    attendance_date: string;
    status: AttendanceStatus;
    change_reason?: string;
  }) =>
    apiRequest<{ message: string; inserted: number; updated: number }>('/api/attendance/bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPersonHistory: (personId: number) =>
    apiRequest<{
      person: Person;
      stats: PersonStats;
      records: AttendanceRecord[];
    }>(`/api/attendance/person/${personId}`),

  getAuditLogs: (attendanceId: number) =>
    apiRequest<{ logs: AttendanceAuditLog[] }>(`/api/attendance/${attendanceId}/audit`),
};
