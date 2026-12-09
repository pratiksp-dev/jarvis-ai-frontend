import React from 'react';
import { ConnectedNodes } from '../components/widgets/ConnectedNodes.jsx';

const LOCATION_LABELS = {
  READY: 'System Location Active',
  DETECTING: 'Detecting System Location...',
  DENIED: 'Permission Needed (Browser Location)',
  TIMEOUT: 'Location Timed Out (Retry or Name City)',
  UNAVAILABLE: 'OS Location Unavailable (Check Windows Location)',
  UNSUPPORTED: 'Geolocation Unsupported',
};

export function Settings({
  voiceMode,
  onChangeVoiceMode,
  autoSpeak,
  onToggleAutoSpeak,
  deviceStatus,
  deviceLocation,
  securityEnabled,
  onClose,
}) {
  return (
    <div className="settings-backdrop" role="dialog" aria-modal="true" aria-label="Jarvis Settings">
      <div className="settings-modal">
        <div className="panel-head">
          <span className="panel-head-title">J.A.R.V.I.S. System Settings</span>
          <button type="button" className="hud-link-btn" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="node-card">
          <div className="node-card-top">
            <strong style={{ fontSize: '0.86rem' }}>Automatic System Location & Time</strong>
            <button type="button" className="hud-link-btn" onClick={deviceLocation.requestLocation}>
              Refresh
            </button>
          </div>
          <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Status: <strong>{LOCATION_LABELS[deviceLocation.locationStatus] || 'Active'}</strong> &bull; Timezone:{' '}
            <strong>{deviceLocation.timeZone}</strong>
          </p>
        </div>

        <div className="node-card">
          <strong style={{ fontSize: '0.86rem' }}>Voice Interaction Protocol</strong>
          <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Jarvis listens automatically for the wake word <strong>&ldquo;Jarvis&rdquo;</strong> when active.
          </p>
          <div style={{ display: 'flex', gap: '8px', marginTop: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="hud-action-btn"
              style={{
                borderColor: voiceMode === 'CLICK_TO_TALK' ? 'var(--neon-cyan)' : 'var(--border-thin)',
                opacity: voiceMode === 'CLICK_TO_TALK' ? 1 : 0.65,
              }}
              onClick={() => onChangeVoiceMode('CLICK_TO_TALK')}
            >
              Click-to-Talk
            </button>
            <button
              type="button"
              className="hud-action-btn"
              style={{
                borderColor: voiceMode === 'CONTINUOUS' ? 'var(--neon-cyan)' : 'var(--border-thin)',
                opacity: voiceMode === 'CONTINUOUS' ? 1 : 0.65,
              }}
              onClick={() => onChangeVoiceMode('CONTINUOUS')}
            >
              Continuous Session
            </button>
            <button
              type="button"
              className="hud-action-btn"
              onClick={() => onToggleAutoSpeak(!autoSpeak)}
            >
              {autoSpeak ? 'Vocal Output: Enabled' : 'Vocal Output: Muted'}
            </button>
          </div>
        </div>

        <ConnectedNodes
          nodes={deviceStatus.nodes}
          currentAlias={deviceStatus.currentAlias}
          syncState={deviceStatus.syncState}
          error={deviceStatus.error}
          securityEnabled={securityEnabled}
          onSync={deviceStatus.syncNode}
          onRefresh={deviceStatus.refreshNodes}
          onRevokeSession={deviceStatus.revokeSession}
        />
      </div>
    </div>
  );
}
