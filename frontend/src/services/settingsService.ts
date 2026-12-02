import { apiRequest } from './api';

export const settingsService = {
  get: () => apiRequest<{ person_id_prefix: string }>('/api/settings'),

  updatePersonPrefix: (prefix: string) =>
    apiRequest<{ person_id_prefix: string; message: string }>('/api/settings/person-prefix', {
      method: 'PUT',
      body: JSON.stringify({ prefix }),
    }),
};
