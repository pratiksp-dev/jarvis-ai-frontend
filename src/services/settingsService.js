import { apiRequest } from './apiClient.js';

export async function fetchAssistantSettings() {
  return apiRequest('/settings');
}

export async function updateAssistantSettings(payload) {
  return apiRequest('/settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}
