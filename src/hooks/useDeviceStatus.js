import { useCallback, useState } from 'react';
import {
  fetchConnectedNodes,
  getOrCreateInternalIdentity,
  revokeNodeSession,
  syncCurrentNode,
} from '../services/deviceService.js';

export function useDeviceStatus() {
  const [nodes, setNodes] = useState([]);
  const [syncState, setSyncState] = useState('PENDING');
  const [error, setError] = useState('');
  const [currentAlias, setCurrentAlias] = useState(() => getOrCreateInternalIdentity().displayAlias);

  const refreshNodes = useCallback(async () => {
    try {
      const list = await fetchConnectedNodes();
      setNodes(list);
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to fetch connected nodes.');
    }
  }, []);

  const syncNode = useCallback(async (newAlias) => {
    setError('');
    try {
      const updated = await syncCurrentNode(newAlias);
      setCurrentAlias(updated.alias);
      setSyncState('SYNCED');
      await refreshNodes();
      return true;
    } catch (err) {
      setSyncState('OFFLINE');
      setError(err.message || 'Unable to synchronize device node.');
      return false;
    }
  }, [refreshNodes]);

  const revokeSession = useCallback(async (tokenId) => {
    try {
      await revokeNodeSession(tokenId);
      await refreshNodes();
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err.message || 'Session revocation requires Cloud Security (Phase 3).' };
    }
  }, [refreshNodes]);

  return {
    nodes,
    currentAlias,
    syncState,
    error,
    syncNode,
    refreshNodes,
    revokeSession,
  };
}
