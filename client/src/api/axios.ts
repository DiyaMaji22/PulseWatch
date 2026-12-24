import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' }
});

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

// Read at request time so the first page load is already authenticated, while
// avoiding sending credentials or workspace headers to public/auth endpoints.
api.interceptors.request.use((config) => {
  const url = config.url || '';
  const skipAuth = url.startsWith('/public/') || url.startsWith('/auth/');
  if (!skipAuth) {
    const token = readStorage('pulsewatch_token');
    const workspaceId = readStorage('pulsewatch_workspace_id');
    if (token) config.headers.Authorization = `Bearer ${token}`;
    if (workspaceId) config.headers['x-workspace-id'] = workspaceId;
  }
  return config;
});

export default api;
