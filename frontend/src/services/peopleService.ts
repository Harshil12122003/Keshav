import { Person, PersonPayload, PersonStats, PersonStatus, PersonStatusHistory } from '../types/person';
import { AttendanceRecord } from '../types/attendance';
import { apiRequest } from './api';

export const peopleService = {
  list: (params?: { search?: string; status?: string; includeDeleted?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status && params.status !== 'All') qs.set('status', params.status);
    if (params?.includeDeleted) qs.set('includeDeleted', 'true');
    const query = qs.toString();
    return apiRequest<{
      people: Person[];
      next_person_code: string;
      counts?: { active_count: number; inactive_count: number; deleted_count: number };
    }>(`/api/people${query ? `?${query}` : ''}`);
  },

  getById: (id: string) =>
    apiRequest<{ person: Person; stats: PersonStats }>(`/api/people/${id}`),

  getHistory: (id: string) =>
    apiRequest<{
      person: Person;
      status_history: PersonStatusHistory[];
      attendance_history: AttendanceRecord[];
    }>(`/api/people/${id}/history`),

  create: (payload: PersonPayload) =>
    apiRequest<{ person: Person }>('/api/people', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  update: (id: string, payload: PersonPayload) =>
    apiRequest<{ person: Person }>(`/api/people/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  updateStatus: (id: string, status: PersonStatus, reason?: string) =>
    apiRequest<{ person: Person }>(`/api/people/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    }),

  reactivate: (id: string, reason?: string) =>
    apiRequest<{ person: Person; message: string }>(`/api/people/${id}/reactivate`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  remove: (id: string) =>
    apiRequest<{ person: Person; message: string }>(`/api/people/${id}`, {
      method: 'DELETE',
    }),
};
