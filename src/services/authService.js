import { apiRequest, clearCsrfToken, setCsrfToken } from './apiClient.js';
import { getOrCreateInternalIdentity } from './deviceService.js';

function applyAuthResponse(data) {
  if (data?.authenticated && data?.csrfToken) {
    setCsrfToken(data.csrfToken);
  } else if (!data?.authenticated) {
    clearCsrfToken();
  }
  return data;
}

export async function fetchAuthStatus() {
  const data = await apiRequest('/auth/status', { skipUnauthorizedNotify: true });
  return applyAuthResponse(data);
}

export async function setupOperatorPasscode({ newPasscode, currentPasscode } = {}) {
  const payload = { newPasscode };
  if (currentPasscode) {
    payload.currentPasscode = currentPasscode;
  }
  const data = await apiRequest('/auth/passcode/setup', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipUnauthorizedNotify: true,
  });
  return applyAuthResponse(data);
}

export async function loginWithPasscode(passcode) {
  const identity = getOrCreateInternalIdentity();
  const data = await apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      passcode,
      deviceUid: identity.internalUid,
      deviceName: identity.displayAlias,
      deviceType: identity.deviceType,
    }),
    skipUnauthorizedNotify: true,
  });
  return applyAuthResponse(data);
}

export async function logoutOperator() {
  try {
    const data = await apiRequest('/auth/logout', {
      method: 'POST',
      skipUnauthorizedNotify: true,
    });
    return applyAuthResponse(data);
  } finally {
    clearCsrfToken();
  }
}

export async function fetchOperatorSessions() {
  const list = await apiRequest('/auth/sessions');
  return Array.isArray(list) ? list : [];
}

export async function revokeOperatorSession(sessionId) {
  return apiRequest(`/auth/sessions/${encodeURIComponent(sessionId)}/revoke`, {
    method: 'POST',
  });
}

export async function revokeOtherOperatorSessions() {
  return apiRequest('/auth/sessions/revoke-others', {
    method: 'POST',
  });
}

export async function createAgentPairing({ deviceUid, deviceLabel } = {}) {
  const identity = getOrCreateInternalIdentity();
  return apiRequest('/agent/pairings', {
    method: 'POST',
    body: JSON.stringify({
      deviceUid: deviceUid || identity.internalUid,
      deviceLabel: deviceLabel || identity.displayAlias || 'Windows Workstation',
    }),
  });
}

export async function fetchAgentPairings() {
  const list = await apiRequest('/agent/pairings');
  return Array.isArray(list) ? list : [];
}

export async function revokeAgentPairing(pairingId) {
  return apiRequest(`/agent/pairings/${encodeURIComponent(pairingId)}/revoke`, {
    method: 'POST',
  });
}
