import React, { useCallback, useEffect, useState } from 'react';
import { UnlockScreen } from '../components/auth/UnlockScreen.jsx';
import { JarvisCore } from '../components/core/JarvisCore.jsx';
import { VoiceControl } from '../components/core/VoiceControl.jsx';
import { FooterBar } from '../components/layout/FooterBar.jsx';
import { Header } from '../components/layout/Header.jsx';
import { HexBackground } from '../components/layout/HexBackground.jsx';
import { useAgentStatus } from '../hooks/useAgentStatus.js';
import { useAuthSession } from '../hooks/useAuthSession.js';
import { useDeviceLocation } from '../hooks/useDeviceLocation.js';
import { useDeviceStatus } from '../hooks/useDeviceStatus.js';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant.js';
import {
  refreshDeviceContextMetadata,
  resolveAndSaveDeviceLocationLabel,
} from '../services/deviceService.js';
import { fetchBackendHealth } from '../services/systemService.js';
import { Settings } from './Settings.jsx';

export function Dashboard() {
  const isOverlay = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('mode') === 'overlay';
  const [showSettings, setShowSettings] = useState(false);
  const [health, setHealth] = useState({
    online: false,
    databaseOnline: false,
    securityEnabled: false,
    checkedAt: null,
  });

  const auth = useAuthSession();
  const deviceStatus = useDeviceStatus();
  const deviceLocation = useDeviceLocation();
  const voice = useVoiceAssistant(deviceLocation.getContextPayload, {
    isOverlay,
    canAccessProtected: auth.canAccessProtected,
  });
  const agentStatus = useAgentStatus({
    backendOnline: health.online,
    canPoll: auth.canAccessProtected,
  });

  const refreshHealthAndSync = useCallback(async () => {
    try {
      const h = await fetchBackendHealth();
      setHealth(h);
      if (h.online && auth.canAccessProtected) {
        await deviceStatus.syncNode();
      }
    } catch {
      setHealth((prev) => ({
        ...prev,
        online: false,
        databaseOnline: false,
        checkedAt: new Date().toISOString(),
      }));
    }
  }, [auth.canAccessProtected, deviceStatus]);

  useEffect(() => {
    if (!auth.ready) return;
    refreshHealthAndSync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.ready, auth.canAccessProtected]);

  useEffect(() => {
    if (!health.online || !auth.canAccessProtected) return undefined;
    let cancelled = false;
    (async () => {
      const modelChanged = await refreshDeviceContextMetadata();
      const locChanged = deviceLocation.coords
        ? await resolveAndSaveDeviceLocationLabel(
          deviceLocation.coords.latitude,
          deviceLocation.coords.longitude,
        )
        : false;
      if (!cancelled && (modelChanged || locChanged)) {
        await deviceStatus.syncNode();
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [health.online, auth.canAccessProtected, deviceLocation.coords?.latitude, deviceLocation.coords?.longitude]);

  useEffect(() => {
    if (auth.requiresUnlock) {
      setShowSettings(false);
      voice.stopVoice?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.requiresUnlock]);

  if (auth.requiresUnlock) {
    return (
      <UnlockScreen
        passcodeConfigured={auth.authStatus.passcodeConfigured}
        locked={auth.authStatus.locked}
        retryAfterSeconds={auth.authStatus.retryAfterSeconds}
        busy={auth.busy}
        error={auth.authError}
        notice={auth.sessionNotice}
        onLogin={auth.login}
        onSetupPasscode={auth.setupAndUnlock}
      />
    );
  }

  return (
    <div className={`voice-shell${isOverlay ? ' voice-shell--overlay' : ''}`}>
      <HexBackground />
      <div className="hud-frame-top-line" aria-hidden="true" />

      <Header
        isOverlay={isOverlay}
        showSettings={showSettings}
        onToggleSettings={() => setShowSettings((prev) => !prev)}
        canLogout={Boolean(auth.authStatus.securityEnabled && auth.authStatus.authenticated)}
        onLogout={auth.logout}
      />

      <main className="landing-center-stage">
        <JarvisCore
          backendOnline={health.online}
          voiceState={voice.voiceState}
          statusMessage={voice.statusMessage}
          screenInspecting={voice.screenInspecting}
          pendingApproval={voice.pendingApproval}
          approvalBusy={voice.approvalBusy}
          onApprove={(id) => voice.decideApproval(id, true)}
          onDeny={(id) => voice.decideApproval(id, false)}
          onActivateCore={
            voice.voiceState === 'IDLE' || voice.voiceState === 'STANDBY' || voice.voiceState === 'UNAVAILABLE'
              ? voice.activateConversation
              : voice.stopVoice
          }
        />

        <VoiceControl
          isSupported={voice.isSupported}
          voiceState={voice.voiceState}
          voiceMode={voice.voiceMode}
          audioLevels={voice.audioLevels}
          onStart={voice.activateConversation}
          onStop={voice.stopVoice}
        />
      </main>

      {!isOverlay && (
        <FooterBar
          online={health.online}
          nodesCount={deviceStatus.nodes.length}
          companion={agentStatus.companion}
        />
      )}

      {showSettings && (
        <Settings
          voiceMode={voice.voiceMode}
          onChangeVoiceMode={voice.setVoiceMode}
          autoSpeak={voice.autoSpeak}
          onToggleAutoSpeak={voice.setAutoSpeak}
          standbyTimeoutSec={voice.standbyTimeoutSec}
          onChangeStandbyTimeout={voice.setStandbyTimeoutSec}
          settingsSyncError={voice.settingsSyncError}
          deviceStatus={deviceStatus}
          deviceLocation={deviceLocation}
          securityEnabled={health.securityEnabled}
          auth={auth}
          agentStatus={agentStatus}
          backendOnline={health.online}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
