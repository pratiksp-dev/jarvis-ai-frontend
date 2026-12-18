const rawBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
const API_BASE = rawBase ? `${rawBase}/api/v1` : '/api/v1';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Strictly in-memory session CSRF token (never persisted to localStorage or sessionStorage).
let inMemoryCsrfToken = null;
let deviceUidProvider = null;
const unauthorizedListeners = new Set();

export class ApiClientError extends Error {
  constructor(message, status, retryAfterSeconds = 0) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function setCsrfToken(token) {
  inMemoryCsrfToken = typeof token === 'string' && token.trim() ? token.trim() : null;
}

export function clearCsrfToken() {
  inMemoryCsrfToken = null;
}

export function getCsrfToken() {
  return inMemoryCsrfToken;
}

export function setDeviceUidProvider(fn) {
  deviceUidProvider = typeof fn === 'function' ? fn : null;
}

export function subscribeUnauthorized(listener) {
  if (typeof listener !== 'function') return () => {};
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

function notifyUnauthorized(detail) {
  unauthorizedListeners.forEach((listener) => {
    try {
      listener(detail);
    } catch {
      // Ignore subscriber errors during invalidation notifications
    }
  });
}

function parseRetryAfter(response, parsed) {
  const headerVal = response?.headers?.get?.('Retry-After');
  if (headerVal) {
    const num = Number(headerVal);
    if (Number.isFinite(num) && num > 0) return num;
  }
  if (parsed && Number.isFinite(Number(parsed.retryAfterSeconds))) {
    return Math.max(0, Number(parsed.retryAfterSeconds));
  }
  return 0;
}

export async function apiRequest(path, options = {}) {
  const { skipUnauthorizedNotify = false, headers: customHeaders = {}, ...restOptions } = options;
  const method = String(restOptions.method || 'GET').trim().toUpperCase();

  const headers = {
    'Content-Type': 'application/json',
    ...customHeaders,
  };

  if (deviceUidProvider && !headers['X-Device-Uid']) {
    const uid = deviceUidProvider();
    if (uid) {
      headers['X-Device-Uid'] = uid;
    }
  }

  if (STATE_CHANGING_METHODS.has(method) && inMemoryCsrfToken && !headers['X-CSRF-Token']) {
    headers['X-CSRF-Token'] = inMemoryCsrfToken;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...restOptions,
    method,
    headers,
  });

  const rawText = await response.text();
  let parsed = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const message = parsed?.message || `Request failed (${response.status})`;
    const retryAfterSeconds = parseRetryAfter(response, parsed);
    if (
      response.status === 401
      && !skipUnauthorizedNotify
      && !path.startsWith('/auth/login')
      && !path.startsWith('/auth/status')
      && !path.startsWith('/auth/passcode/setup')
    ) {
      clearCsrfToken();
      notifyUnauthorized({ status: 401, path, message });
    }
    throw new ApiClientError(message, response.status, retryAfterSeconds);
  }

  return parsed;
}

export async function synthesizeSpeechBlob(text, voiceId) {
  const headers = {
    'Content-Type': 'application/json',
  };

  if (deviceUidProvider) {
    const uid = deviceUidProvider();
    if (uid) {
      headers['X-Device-Uid'] = uid;
    }
  }

  if (inMemoryCsrfToken) {
    headers['X-CSRF-Token'] = inMemoryCsrfToken;
  }

  const body = voiceId ? { text, voiceId } : { text };
  const response = await fetch(`${API_BASE}/tts/speak`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    if (response.status === 401) {
      clearCsrfToken();
      notifyUnauthorized({ status: 401, path: '/tts/speak', message: 'Authentication required' });
    }
    throw new ApiClientError(`TTS request failed (${response.status})`, response.status);
  }

  const contentType = response.headers?.get?.('content-type') || '';
  if (contentType && !contentType.includes('audio')) {
    throw new ApiClientError('Unexpected TTS response content type', 502);
  }

  if (typeof response.blob !== 'function') {
    throw new ApiClientError('TTS blob unavailable', 502);
  }
  const blob = await response.blob();
  if (!blob || blob.size === 0) {
    throw new ApiClientError('Empty TTS audio received', 502);
  }
  return blob;
}
