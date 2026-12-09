import { apiRequest } from './apiClient.js';

export async function fetchBackendHealth() {
  const data = await apiRequest('/health');
  // Intentionally omit any external AI provider/model identity from UI state.
  return {
    online: data?.status === 'UP',
    databaseOnline: data?.database === 'UP',
    securityEnabled: Boolean(data?.securityEnabled),
    checkedAt: data?.timestamp || new Date().toISOString(),
  };
}

export async function collectSystemTelemetry() {
  const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const hardwareCores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency
    ? navigator.hardwareConcurrency
    : null;
  const deviceMemoryGb = typeof navigator !== 'undefined' && navigator.deviceMemory
    ? navigator.deviceMemory
    : null;

  let storageUsagePercent = null;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      if (estimate?.quota && estimate.quota > 0 && typeof estimate.usage === 'number') {
        storageUsagePercent = Math.min(100, Math.round((estimate.usage / estimate.quota) * 100));
      }
    } catch {
      storageUsagePercent = null;
    }
  }

  let battery = null;
  if (typeof navigator !== 'undefined' && typeof navigator.getBattery === 'function') {
    try {
      const manager = await navigator.getBattery();
      battery = {
        percent: Math.round(manager.level * 100),
        charging: Boolean(manager.charging),
      };
    } catch {
      battery = null;
    }
  }

  return {
    networkConnected: online,
    hardwareCores,
    deviceMemoryGb,
    storageUsagePercent,
    battery,
    // Browsers cannot measure OS-level CPU or live RAM utilization directly.
    cpuUtilizationPercent: null,
    ramUtilizationPercent: null,
    measuredAt: new Date().toISOString(),
  };
}
