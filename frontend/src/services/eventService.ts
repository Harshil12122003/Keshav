import { EventAuditLog, SabhaEvent, SabhaEventPayload } from '../types/event';
import { apiRequest } from './api';

export const eventService = {
  list: (params?: { status?: string; sessionId?: number; startDate?: string; endDate?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'All') qs.set('status', params.status);
    if (params?.sessionId) qs.set('sessionId', String(params.sessionId));
    if (params?.startDate) qs.set('startDate', params.startDate);
    if (params?.endDate) qs.set('endDate', params.endDate);
    const query = qs.toString();
    return apiRequest<{ events: SabhaEvent[] }>(`/api/events${query ? `?${query}` : ''}`);
  },

  getById: (id: string) =>
    apiRequest<{ event: SabhaEvent; audit_logs: EventAuditLog[] }>(`/api/events/${id}`),

  create: (payload: SabhaEventPayload) =>
    apiRequest<{ event: SabhaEvent }>('/api/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  update: (id: string, payload: Partial<SabhaEventPayload>) =>
    apiRequest<{ event: SabhaEvent }>(`/api/events/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  start: (id: string) =>
    apiRequest<{ event: SabhaEvent }>(`/api/events/${id}/start`, {
      method: 'POST',
    }),

  cancel: (id: string, reason?: string) =>
    apiRequest<{ event: SabhaEvent }>(`/api/events/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  complete: (id: string) =>
    apiRequest<{
      event: SabhaEvent;
      already_completed: boolean;
      auto_marked_absent: number;
      auto_deactivated_codes: string[];
    }>(`/api/events/${id}/complete`, {
      method: 'POST',
    }),

  reopen: (id: string, reason: string) =>
    apiRequest<{ event: SabhaEvent }>(`/api/events/${id}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
};
