import React from 'react';

const STATE_CAPTIONS = {
  IDLE: 'Voice Paused',
  STANDBY: 'Listening for "Jarvis"',
  LISTENING: 'Listening Live',
  PROCESSING: 'Processing',
  SPEAKING: 'Speaking',
  EXECUTING: 'Executing',
  UNAVAILABLE: 'Mic Unavailable in Browser',
};

function WaveformWing({ side, levels, voiceState }) {
  const isSpeaking = voiceState === 'SPEAKING';
  const isListening = voiceState === 'LISTENING';
  const isProcessing = voiceState === 'PROCESSING';

  return (
    <div
      className={`waveform-wing ${side} ${isSpeaking ? 'speaking' : ''} ${isListening ? 'listening' : ''} ${isProcessing ? 'processing' : ''}`}
      aria-hidden="true"
    >
      {levels.map((level, idx) => (
        <span
          key={idx}
          className="wave-bar"
          style={{
            transform: isSpeaking ? undefined : `scaleY(${isListening ? level : level})`,
            opacity: isListening || isSpeaking ? 0.96 : isProcessing ? 0.65 : 0.36,
            animationDelay: isSpeaking ? `${idx * 0.045}s` : undefined,
          }}
        />
      ))}
    </div>
  );
}

export function VoiceControl({
  isSupported,
  voiceState,
  voiceMode,
  audioLevels,
  onStart,
  onStop,
}) {
  const isConversationActive = voiceState !== 'IDLE' && voiceState !== 'STANDBY' && voiceState !== 'UNAVAILABLE';
  const showStop = voiceState !== 'IDLE' && voiceState !== 'UNAVAILABLE';
  const stateClass = voiceState.toLowerCase();

  const handleToggle = () => {
    if (isConversationActive) {
      onStop();
    } else {
      onStart();
    }
  };

  return (
    <div className={`voice-stage voice-state-${stateClass}`}>
      <div className="voice-symmetry-row">
        <WaveformWing side="left" levels={audioLevels} voiceState={voiceState} />

        <button
          type="button"
          className={`voice-mic-hud ${stateClass}`}
          onClick={handleToggle}
          aria-label={isConversationActive ? 'Stop voice assistant' : 'Activate voice assistant'}
          title={isSupported ? 'Activate Voice Command' : 'Voice unsupported in this browser'}
        >
          {voiceState === 'LISTENING' && <span className="mic-sonar-ring" aria-hidden="true" />}

          <svg className="mic-hud-svg" viewBox="0 0 120 120" aria-hidden="true">
            <g className="mic-ring-outer">
              <circle
                cx="60"
                cy="60"
                r="55"
                fill="none"
                stroke="rgba(0, 217, 255, 0.38)"
                strokeWidth="1.5"
                strokeDasharray="24 12 8 12"
              />
            </g>
            <g className="mic-ring-mid">
              <circle
                cx="60"
                cy="60"
                r="45"
                fill="none"
                stroke="currentColor"
                strokeWidth="5"
                strokeDasharray="56 18 22 14 78 22"
              />
            </g>
            <circle
              cx="60"
              cy="60"
              r="36"
              fill="rgba(3, 18, 34, 0.88)"
              stroke="rgba(0, 217, 255, 0.68)"
              strokeWidth="1.6"
            />
          </svg>

          <svg className="mic-glyph" width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 14a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 1 0-7 0v5A3.5 3.5 0 0 0 12 14Z" />
            <path
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              d="M18.5 10.5a6.5 6.5 0 0 1-13 0M12 17v4m-3.5 0h7"
            />
          </svg>
        </button>

        <WaveformWing side="right" levels={audioLevels} voiceState={voiceState} />
      </div>

      <div className="voice-status-row">
        <span className={`voice-status-badge state-${stateClass}`}>
          <span className="voice-badge-dot" aria-hidden="true" />
          {STATE_CAPTIONS[voiceState] || 'Mic Ready'}
        </span>
        <span className="voice-mode-tag">
          {voiceMode === 'CONTINUOUS' ? 'Continuous' : 'Click-to-Talk'}
        </span>
        {showStop && (
          <button type="button" className="voice-stop-pill" onClick={onStop}>
            Stop
          </button>
        )}
      </div>
    </div>
  );
}
