import { apiRequest, setDeviceUidProvider } from './apiClient.js';

const DEVICE_UID_KEY = 'jarvis_device_uid';
const DEVICE_NAME_KEY = 'jarvis_device_name';
const CALLSIGN_PREFIXES = ['NODE', 'ORBIT', 'HELIOS', 'UNIT', 'PULSE', 'NEXUS'];

function fnv1aHash(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Deterministically maps a backend device identity into a privacy-safe display callsign
 * (e.g., NODE-7X9A, ORBIT-42) without exposing the underlying UUID or database ID.
 */
export function toPrivacyAlias(deviceUid) {
  const seed = String(deviceUid || 'default');
  const hash = fnv1aHash(seed);
  const prefix = CALLSIGN_PREFIXES[hash % CALLSIGN_PREFIXES.length];
  if (prefix === 'ORBIT' || prefix === 'HELIOS') {
    const num = String((hash % 89) + 10);
    return `${prefix}-${num}`;
  }
  const suffix = hash.toString(36).toUpperCase().padStart(4, '0').slice(-4);
  return `${prefix}-${suffix}`;
}

export function detectDeviceCategory() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
  const width = typeof window !== 'undefined' ? window.innerWidth : 1280;

  if (ua.includes('android')) {
    return width >= 768 ? 'ANDROID_TABLET_PWA' : 'ANDROID_MOBILE_PWA';
  }
  if (ua.includes('windows')) {
    return 'WINDOWS_PWA';
  }
  return 'OTHER';
}

export function formatCategoryLabel(deviceType) {
  switch (deviceType) {
    case 'WINDOWS_PWA':
      return 'Workstation';
    case 'ANDROID_MOBILE_PWA':
      return 'Mobile Terminal';
    case 'ANDROID_TABLET_PWA':
      return 'Tablet Console';
    default:
      return 'Web Terminal';
  }
}

export function getOrCreateInternalIdentity() {
  let uid = localStorage.getItem(DEVICE_UID_KEY);
  if (!uid) {
    uid = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : '00000000-0000-4000-8000-000000000001';
    localStorage.setItem(DEVICE_UID_KEY, uid);
  }

  const deviceType = detectDeviceCategory();
  const savedLabel = localStorage.getItem(DEVICE_NAME_KEY);
  const defaultAlias = toPrivacyAlias(uid);

  return {
    internalUid: uid,
    deviceType,
    displayAlias: savedLabel && savedLabel.trim() ? savedLabel.trim() : defaultAlias,
  };
}

setDeviceUidProvider(() => getOrCreateInternalIdentity().internalUid);

export function savePreferredAlias(alias) {
  localStorage.setItem(DEVICE_NAME_KEY, alias.trim());
}

let inFlightSync = null;

/**
 * Registers or updates this device using its real persistent backend UUID,
 * returning only privacy-safe presentation fields to UI components.
 */
export async function syncCurrentNode(customAlias) {
  if (!customAlias?.trim() && inFlightSync) {
    return inFlightSync;
  }

  const identity = getOrCreateInternalIdentity();
  const aliasToPersist = customAlias?.trim() || identity.displayAlias;
  if (customAlias?.trim()) {
    savePreferredAlias(aliasToPersist);
  }

  const requestPromise = apiRequest('/devices/register', {
    method: 'POST',
    body: JSON.stringify({
      deviceUid: identity.internalUid,
      deviceName: aliasToPersist,
      deviceType: identity.deviceType,
    }),
  }).then((record) => sanitizeDeviceRecord(record, identity.internalUid));

  if (!customAlias?.trim()) {
    inFlightSync = requestPromise.finally(() => {
      inFlightSync = null;
    });
    return inFlightSync;
  }

  return requestPromise;
}

export async function fetchConnectedNodes() {
  const identity = getOrCreateInternalIdentity();
  const list = await apiRequest('/devices');
  if (!Array.isArray(list)) return [];
  return list.map((item) => sanitizeDeviceRecord(item, identity.internalUid));
}

export async function revokeNodeSession(tokenId) {
  return apiRequest(`/auth/sessions/${encodeURIComponent(tokenId)}/revoke`, {
    method: 'POST',
  });
}

function sanitizeDeviceRecord(record, currentInternalUid) {
  const lastSeenMs = record?.lastSeenAt ? new Date(record.lastSeenAt).getTime() : 0;
  const ageMinutes = lastSeenMs ? (Date.now() - lastSeenMs) / 60000 : Infinity;
  const connectionStatus = ageMinutes <= 5 ? 'ONLINE' : ageMinutes <= 60 ? 'IDLE' : 'OFFLINE';

  const safeAlias = record?.deviceName?.trim() || toPrivacyAlias(record?.deviceUid);

  return {
    nodeKey: toPrivacyAlias(record?.deviceUid),
    alias: safeAlias,
    category: formatCategoryLabel(record?.deviceType),
    rawCategory: record?.deviceType || 'OTHER',
    isCurrent: record?.deviceUid === currentInternalUid,
    connectionStatus,
    lastSeenAt: record?.lastSeenAt || null,
  };
}
