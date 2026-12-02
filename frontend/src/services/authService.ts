import { Admin } from '../types/admin';
import { apiRequest } from './api';

export const authService = {
  login: (username: string, password: string) =>
    apiRequest<{ admin: Admin }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  logout: () =>
    apiRequest<{ message: string }>('/api/auth/logout', {
      method: 'POST',
    }),

  me: () => apiRequest<{ admin: Admin }>('/api/auth/me'),

  changePassword: (currentPassword: string, newPassword: string) =>
    apiRequest<{ message: string }>('/api/auth/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
};
