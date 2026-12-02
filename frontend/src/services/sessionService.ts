import { Session, SessionPayload } from '../types/session';
import { apiRequest } from './api';

export const sessionService = {
  list: () => apiRequest<{ sessions: Session[] }>('/api/sessions'),

  create: (payload: SessionPayload) =>
    apiRequest<{ session: Session }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  update: (id: number, payload: SessionPayload) =>
    apiRequest<{ session: Session }>(`/api/sessions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  remove: (id: number) =>
    apiRequest<{ message: string }>(`/api/sessions/${id}`, {
      method: 'DELETE',
    }),
};
