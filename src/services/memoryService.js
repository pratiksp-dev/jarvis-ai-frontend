import { apiRequest } from './apiClient.js';

export async function fetchMemories({ category, q } = {}) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (q && q.trim()) params.set('q', q.trim());
  const suffix = params.toString() ? `?${params.toString()}` : '';
  return apiRequest(`/memories${suffix}`);
}

export async function createMemory({ category = 'GENERAL', content, sourceType = 'MANUAL_UI' }) {
  return apiRequest('/memories', {
    method: 'POST',
    body: JSON.stringify({ category, content, sourceType }),
  });
}

export async function updateMemory(id, { category, content }) {
  return apiRequest(`/memories/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({ category, content }),
  });
}

export async function deleteMemory(id) {
  return apiRequest(`/memories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
