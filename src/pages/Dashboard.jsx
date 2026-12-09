import React, { useCallback, useEffect, useState } from 'react';
import { JarvisCore } from '../components/core/JarvisCore.jsx';
import { VoiceControl } from '../components/core/VoiceControl.jsx';
import { FooterBar } from '../components/layout/FooterBar.jsx';
import { Header } from '../components/layout/Header.jsx';
import { HexBackground } from '../components/layout/HexBackground.jsx';
import { useDeviceLocation } from '../hooks/useDeviceLocation.js';
import { useDeviceStatus } from '../hooks/useDeviceStatus.js';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant.js';
import { fetchBackendHealth } from '../services/systemService.js';
import { Settings } from './Settings.jsx';

export function Dashboard() {
  const [showSettings, setShowSettings] = useState(false);
  const [health, setHealth] = useState({
    online: false,
    databaseOnline: false,
    securityEnabled: false,
    checkedAt: null,
  });

  const deviceStatus = useDeviceStatus();
  const deviceLocation = useDeviceLocation();
  const voice = useVoiceAssistant(deviceLocation.getContextPayload);

  const refreshHealthAndSync = useCallback(async () => {
    try {
      const h = await fetchBackendHealth();
      setHealth(h);
      if (h.online) {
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
  }, [deviceStatus]);

  useEffect(() => {
    refreshHealthAndSync();
    // Initial boot connection check
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="voice-shell">
      <HexBackground />
      <div className="hud-frame-top-line" aria-hidden="true" />

      <Header
        showSettings={showSettings}
        onToggleSettings={() => setShowSettings((prev) => !prev)}
      />

      <main className="landing-center-stage">
        <JarvisCore
          backendOnline={health.online}
          voiceState={voice.voiceState}
          statusMessage={voice.statusMessage}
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

      <FooterBar online={health.online} nodesCount={deviceStatus.nodes.length} />

      {showSettings && (
        <Settings
          voiceMode={voice.voiceMode}
          onChangeVoiceMode={voice.setVoiceMode}
          autoSpeak={voice.autoSpeak}
          onToggleAutoSpeak={voice.setAutoSpeak}
          deviceStatus={deviceStatus}
          deviceLocation={deviceLocation}
          securityEnabled={health.securityEnabled}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
