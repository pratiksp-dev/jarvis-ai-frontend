import { apiRequest } from './apiClient.js';

export const COMPANION_STATES = {
  ONLINE: {
    code: 'ONLINE',
    label: 'Paired & Online',
    shortLabel: 'Desktop: Online',
    tone: 'online',
    recoveryGuidance: 'Windows companion is paired, connected, and ready for desktop or browser tasks.',
  },
  DESKTOP_AGENT_OFFLINE: {
    code: 'DESKTOP_AGENT_OFFLINE',
    label: 'Paired (Offline)',
    shortLabel: 'Desktop: Offline',
    tone: 'warning',
    recoveryGuidance: 'This Windows device is paired, but the companion agent is disconnected. Start tejas-windows-agent on your PC and verify connectivity.',
  },
  DESKTOP_AGENT_NOT_PAIRED: {
    code: 'DESKTOP_AGENT_NOT_PAIRED',
    label: 'Not Paired',
    shortLabel: 'Desktop: Not Paired',
    tone: 'warning',
    recoveryGuidance: 'Generate a pairing credential in Settings and pair your Windows companion agent before running desktop tasks.',
  },
  DESKTOP_AGENT_NOT_INSTALLED: {
    code: 'DESKTOP_AGENT_NOT_INSTALLED',
    label: 'Not Installed',
    shortLabel: 'Desktop: Not Installed',
    tone: 'offline',
    recoveryGuidance: 'No Windows companion installation is paired with this operator account yet. Install and pair windows-agent on your Windows PC.',
  },
  DESKTOP_COMPANION_DISABLED: {
    code: 'DESKTOP_COMPANION_DISABLED',
    label: 'Companion Disabled',
    shortLabel: 'Desktop: Disabled',
    tone: 'offline',
    recoveryGuidance: 'Desktop companion routing is disabled in backend configuration.',
  },
  DESKTOP_TOOL_NOT_REGISTERED: {
    code: 'DESKTOP_TOOL_NOT_REGISTERED',
    label: 'Capability Unavailable',
    shortLabel: 'Desktop: Capability Unavailable',
    tone: 'warning',
    recoveryGuidance: 'The Windows companion is connected, but the requested capability is not registered or allowed.',
  },
  BACKEND_UNREACHABLE: {
    code: 'BACKEND_UNREACHABLE',
    label: 'Status Unknown (Backend Offline)',
    shortLabel: 'Desktop: Unverified',
    tone: 'offline',
    recoveryGuidance: 'Backend API is unreachable, so Windows companion availability cannot be verified.',
  },
};

export function classifyCompanionStatus(rawStatus, { backendOnline = true, requestedCapability = '' } = {}) {
  if (!backendOnline || !rawStatus) {
    return {
      ...COMPANION_STATES.BACKEND_UNREACHABLE,
      paired: false,
      agentReachable: false,
      agentMode: 'NONE',
      deviceAlias: null,
      registeredCapabilities: [],
      requestedCapability: requestedCapability || null,
      capabilityAvailable: false,
      screenInspecting: false,
    };
  }

  const caps = Array.isArray(rawStatus.registeredCapabilities) ? rawStatus.registeredCapabilities : [];
  let code = String(rawStatus.statusCode || '').trim();
  const cleanReq = String(requestedCapability || rawStatus.requestedCapability || '').trim();

  if (!code) {
    code = rawStatus.agentReachable ? 'ONLINE' : 'DESKTOP_AGENT_OFFLINE';
  }

  let capAvailable = typeof rawStatus.capabilityAvailable === 'boolean'
    ? rawStatus.capabilityAvailable
    : (!cleanReq || (Boolean(rawStatus.agentReachable) && caps.includes(cleanReq)));

  if (code === 'ONLINE' && cleanReq && !capAvailable) {
    code = 'DESKTOP_TOOL_NOT_REGISTERED';
    capAvailable = false;
  }

  const meta = COMPANION_STATES[code] || COMPANION_STATES.DESKTOP_AGENT_OFFLINE;
  const paired = typeof rawStatus.paired === 'boolean'
    ? rawStatus.paired
    : (code === 'ONLINE' || code === 'DESKTOP_AGENT_OFFLINE' || code === 'DESKTOP_TOOL_NOT_REGISTERED');

  return {
    ...meta,
    code,
    paired,
    agentReachable: Boolean(rawStatus.agentReachable),
    agentMode: rawStatus.agentMode || 'NONE',
    deviceAlias: rawStatus.deviceAlias || null,
    registeredCapabilities: caps,
    requestedCapability: cleanReq || null,
    capabilityAvailable: capAvailable,
    screenInspecting: Boolean(rawStatus.screenInspecting),
    loopbackOnly: Boolean(rawStatus.loopbackOnly),
    recoveryGuidance: rawStatus.recoveryGuidance || meta.recoveryGuidance,
  };
}

export async function fetchAgentStatus({ capability } = {}) {
  const params = new URLSearchParams();
  if (capability && String(capability).trim()) {
    params.set('capability', String(capability).trim());
  }
  const suffix = params.toString() ? `?${params.toString()}` : '';
  return apiRequest(`/agent/status${suffix}`);
}
