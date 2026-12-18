import { useCallback, useEffect, useState } from 'react';
import { classifyCompanionStatus, fetchAgentStatus } from '../services/agentService.js';

export function useAgentStatus({ backendOnline, canPoll }) {
  const [rawStatus, setRawStatus] = useState(null);
  const [selectedCapability, setSelectedCapability] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const refreshAgentStatus = useCallback(async (capabilityOverride) => {
    const capability = capabilityOverride !== undefined ? capabilityOverride : selectedCapability;
    if (!backendOnline || !canPoll) {
      setRawStatus(null);
      setError('');
      return null;
    }
    setLoading(true);
    setError('');
    try {
      const next = await fetchAgentStatus({ capability });
      setRawStatus(next);
      return next;
    } catch (err) {
      setRawStatus(null);
      setError(err?.message || 'Unable to query Windows companion status.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [backendOnline, canPoll, selectedCapability]);

  useEffect(() => {
    if (!backendOnline || !canPoll) {
      setRawStatus(null);
      return undefined;
    }
    refreshAgentStatus();
    const pollMs = rawStatus?.statusCode === 'ONLINE' ? 45000 : 15000;
    const timer = setInterval(() => {
      refreshAgentStatus();
    }, pollMs);
    return () => clearInterval(timer);
  }, [backendOnline, canPoll, rawStatus?.statusCode, refreshAgentStatus]);

  const companion = classifyCompanionStatus(rawStatus, {
    backendOnline,
    requestedCapability: selectedCapability,
  });

  return {
    rawStatus,
    companion,
    selectedCapability,
    setSelectedCapability,
    loading,
    error,
    refreshAgentStatus,
  };
}
