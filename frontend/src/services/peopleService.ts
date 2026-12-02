import { Person, PersonPayload, PersonStats, PersonStatus } from '../types/person';
import { apiRequest } from './api';

export const peopleService = {
  list: (params?: { search?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status && params.status !== 'All') qs.set('status', params.status);
    const query = qs.toString();
    return apiRequest<{ people: Person[]; next_person_code: string }>(
      `/api/people${query ? `?${query}` : ''}`
    );
  },

  getById: (id: number) =>
    apiRequest<{ person: Person; stats: PersonStats }>(`/api/people/${id}`),

  create: (payload: PersonPayload) =>
    apiRequest<{ person: Person }>('/api/people', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  update: (id: number, payload: PersonPayload) =>
    apiRequest<{ person: Person }>(`/api/people/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  updateStatus: (id: number, status: PersonStatus) =>
    apiRequest<{ person: Person }>(`/api/people/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  remove: (id: number) =>
    apiRequest<{ message: string }>(`/api/people/${id}`, {
      method: 'DELETE',
    }),
};
