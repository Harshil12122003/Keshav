import { apiRequest } from './api';

export interface ReportRecord {
  person_code: string;
  full_name: string;
  session_name: string;
  attendance_date: string;
  status: 'Present' | 'Absent';
  marked_at: string;
}

export interface ReportSummary {
  total_registered: number;
  total_records: number;
  total_present: number;
  total_absent: number;
  attendance_percentage: number;
}

export interface ReportResponse {
  report_type: string;
  date?: string;
  start_date?: string;
  end_date?: string;
  summary: ReportSummary;
  records: ReportRecord[];
}

export const reportService = {
  getDaily: (date: string, sessionId?: number) => {
    const qs = new URLSearchParams({ date });
    if (sessionId) qs.set('sessionId', String(sessionId));
    return apiRequest<ReportResponse>(`/api/reports/daily?${qs.toString()}`);
  },

  getWeekly: (date?: string, startDate?: string, endDate?: string, sessionId?: number) => {
    const qs = new URLSearchParams();
    if (date) qs.set('date', date);
    if (startDate) qs.set('startDate', startDate);
    if (endDate) qs.set('endDate', endDate);
    if (sessionId) qs.set('sessionId', String(sessionId));
    return apiRequest<ReportResponse>(`/api/reports/weekly?${qs.toString()}`);
  },

  getMonthly: (month: string, sessionId?: number) => {
    const qs = new URLSearchParams({ month });
    if (sessionId) qs.set('sessionId', String(sessionId));
    return apiRequest<ReportResponse>(`/api/reports/monthly?${qs.toString()}`);
  },

  getIndividual: (personId: number, startDate?: string, endDate?: string, sessionId?: number) => {
    const qs = new URLSearchParams({ personId: String(personId) });
    if (startDate) qs.set('startDate', startDate);
    if (endDate) qs.set('endDate', endDate);
    if (sessionId) qs.set('sessionId', String(sessionId));
    return apiRequest<ReportResponse>(`/api/reports/individual?${qs.toString()}`);
  },

  getExportUrl: (params: {
    type: string;
    format: 'pdf' | 'xlsx' | 'csv';
    date?: string;
    startDate?: string;
    endDate?: string;
    month?: string;
    sessionId?: number;
    personId?: number;
  }) => {
    const qs = new URLSearchParams({ type: params.type, format: params.format });
    if (params.date) qs.set('date', params.date);
    if (params.startDate) qs.set('startDate', params.startDate);
    if (params.endDate) qs.set('endDate', params.endDate);
    if (params.month) qs.set('month', params.month);
    if (params.sessionId) qs.set('sessionId', String(params.sessionId));
    if (params.personId) qs.set('personId', String(params.personId));
    return `/api/reports/export?${qs.toString()}`;
  },
};
