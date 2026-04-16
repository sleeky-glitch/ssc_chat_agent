import axios from 'axios';

const BASE = import.meta.env.VITE_API_URL || 'http://localhost:8100/api/v1';

const api = axios.create({
  baseURL: BASE,
  timeout: 120_000, // 2 min — LLM can be slow
});

// ── Files ────────────────────────────────────────────────────────────────────

export const uploadFile = (formData, onProgress) =>
  api.post('/files/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: onProgress,
  });

export const listFiles = (params) => api.get('/files', { params });
export const getFile = (id) => api.get(`/files/${id}`);
export const updateFile = (id, payload) => api.patch(`/files/${id}`, payload);
export const deleteFile = (id) => api.delete(`/files/${id}`);
export const reprocessFile = (id) => api.post(`/files/${id}/reprocess`);

// ── Chat ─────────────────────────────────────────────────────────────────────

export const askQuestion = (payload) => api.post('/chat/ask', payload);
export const createSession = (payload) => api.post('/chat/sessions', payload);
export const listSessions = () => api.get('/chat/sessions');
export const getSession = (id) => api.get(`/chat/sessions/${id}`);
export const deleteSession = (id) => api.delete(`/chat/sessions/${id}`);
export const getMessages = (sessionId) => api.get(`/chat/sessions/${sessionId}/messages`);

// Streaming ask — returns an EventSource
export const askStream = (payload) => {
  const url = new URL(`${BASE}/chat/ask/stream`);
  // POST via fetch since EventSource only supports GET
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
};

// ── Stats ────────────────────────────────────────────────────────────────────

export const getStats = () => api.get('/stats');
export const getModels = () => api.get('/stats/models');

export default api;
