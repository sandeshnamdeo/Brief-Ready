// public/js/api.js — Centralized fetch wrapper with private workspace isolation, cold-start hint & timeout
const API_TIMEOUT_MS = 65000;
const COLD_START_HINT_MS = 4500;
const WORKSPACE_STORAGE_KEY = 'briefready_workspace_id';
const WORKSPACE_ID_PATTERN = /^[a-zA-Z0-9_-]{8,80}$/;

let fallbackWorkspaceId = null;

function generateWorkspaceId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ws_${crypto.randomUUID()}`;
  }
  return `ws_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function getWorkspaceId() {
  try {
    let id = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!id || !WORKSPACE_ID_PATTERN.test(id)) {
      id = generateWorkspaceId();
      window.localStorage.setItem(WORKSPACE_STORAGE_KEY, id);
    }
    return id;
  } catch {
    if (!fallbackWorkspaceId) fallbackWorkspaceId = generateWorkspaceId();
    return fallbackWorkspaceId;
  }
}

export async function apiRequest(url, options = {}, { onSlowServer } = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  const slowTimer =
    typeof onSlowServer === 'function'
      ? setTimeout(() => onSlowServer(), COLD_START_HINT_MS)
      : null;

  try {
    const response = await fetch(url, {
      ...options,
      credentials: 'same-origin',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Workspace-Id': getWorkspaceId(),
        ...(options.headers || {})
      }
    });

    const contentType = response.headers.get('content-type') || '';
    const payload = contentType.includes('application/json')
      ? await response.json().catch(() => ({}))
      : { error: { message: await response.text() } };

    if (!response.ok) {
      const msg =
        payload?.error?.message ||
        (typeof payload?.error === 'string' ? payload.error : null) ||
        payload?.message ||
        `Request failed (${response.status})`;
      const err = new Error(msg);
      err.status = response.status;
      err.code = payload?.error?.code || null;
      throw err;
    }

    return payload;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(
        'Server took too long to respond. Render free hosting may be waking up — please click Retry.'
      );
    }
    if (err instanceof TypeError && !navigator.onLine) {
      throw new Error('You appear to be offline. Check your connection and click Retry.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    if (slowTimer) clearTimeout(slowTimer);
  }
}

export const BriefAPI = {
  health: () => apiRequest('/api/health', { method: 'GET' }),
  list: () => apiRequest('/api/analyses', { method: 'GET' }),
  get: (id) => apiRequest(`/api/analyses/${encodeURIComponent(id)}`, { method: 'GET' }),
  create: (body, hooks) =>
    apiRequest('/api/analyses', { method: 'POST', body: JSON.stringify(body) }, hooks),
  update: (id, body) =>
    apiRequest(`/api/analyses/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body)
    }),
  remove: (id) =>
    apiRequest(`/api/analyses/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  clearAll: () => apiRequest('/api/analyses?confirm=true', { method: 'DELETE' }),
  importLocal: (items) =>
    apiRequest('/api/analyses/import', {
      method: 'POST',
      body: JSON.stringify({ items })
    }),
  reconcile: (id, clientReply, hooks) =>
    apiRequest(
      `/api/analyses/${encodeURIComponent(id)}/reconcile`,
      { method: 'POST', body: JSON.stringify({ clientReply }) },
      hooks
    ),
  createShare: (id, regenerate = false) =>
    apiRequest(`/api/analyses/${encodeURIComponent(id)}/share`, {
      method: 'POST',
      body: JSON.stringify({ regenerate })
    }),
  revokeShare: (id) =>
    apiRequest(`/api/analyses/${encodeURIComponent(id)}/share`, { method: 'DELETE' }),
  getShared: (token) =>
    apiRequest(`/api/share/${encodeURIComponent(token)}`, { method: 'GET' })
};