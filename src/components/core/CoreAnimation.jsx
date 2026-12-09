import React from 'react';

const STATE_LABELS = {
  IDLE: 'Paused',
  STANDBY: 'Ready',
  LISTENING: 'Listening',
  PROCESSING: 'Processing',
  SPEAKING: 'Speaking',
  EXECUTING: 'Executing',
  OFFLINE: 'Offline',
  UNAVAILABLE: 'Voice Unavailable',
};

export function CoreAnimation({ backendOnline, voiceState, onActivate }) {
  const effectiveState = !backendOnline && voiceState === 'IDLE' ? 'OFFLINE' : voiceState;
  const label = STATE_LABELS[effectiveState] || 'Idle';

  return (
    <div className="core-stage-wrap">
      <div
        className={`jarvis-core-box core-state-${effectiveState.toLowerCase()}`}
        role="button"
        tabIndex={0}
        onClick={onActivate}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onActivate?.();
          }
        }}
        aria-label={`J.A.R.V.I.S. Core — ${label}`}
      >
        <svg className="jarvis-core-svg" viewBox="0 0 400 400" aria-hidden="true">
          <defs>
            <radialGradient id="coreAura" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#00D9FF" stopOpacity="0.65" />
              <stop offset="52%" stopColor="#1677FF" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#030913" stopOpacity="0" />
            </radialGradient>
          </defs>

          <circle cx="200" cy="200" r="184" fill="url(#coreAura)" className="core-pulse-ring" />

          {/* Tilted 3D-like orbital rings matching reference */}
          <ellipse
            cx="200"
            cy="200"
            rx="192"
            ry="66"
            fill="none"
            stroke="rgba(56, 169, 255, 0.34)"
            strokeWidth="1.2"
            transform="rotate(-12 200 200)"
          />
          <ellipse
            cx="200"
            cy="200"
            rx="178"
            ry="48"
            fill="none"
            stroke="rgba(0, 217, 255, 0.28)"
            strokeWidth="1.1"
            transform="rotate(14 200 200)"
          />

          {/* Subtle electric-blue orbital particles */}
          <g className="core-spin-slow">
            <circle cx="200" cy="36" r="3.5" fill="#00D9FF" />
            <circle cx="352" cy="240" r="2.5" fill="#38A9FF" />
            <circle cx="56" cy="262" r="2.5" fill="#8B5CF6" />
          </g>

          {/* Outer segmented HUD circle */}
          <g className="core-spin-slow">
            <circle
              cx="200"
              cy="200"
              r="160"
              fill="none"
              stroke="rgba(0, 217, 255, 0.42)"
              strokeWidth="2.5"
              strokeDasharray="24 10 8 10"
            />
          </g>

          {/* Counter-rotating heavy energy arcs */}
          <g className="core-spin-reverse">
            <circle
              cx="200"
              cy="200"
              r="138"
              fill="none"
              stroke="#1677FF"
              strokeWidth="7"
              strokeDasharray="78 24 28 16 102 28"
              opacity="0.92"
            />
            <path
              d="M 326 144 A 138 138 0 0 1 320 264"
              fill="none"
              stroke="#00D9FF"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          </g>

          {/* Fast inner precision ring */}
          <g className="core-spin-fast">
            <circle
              cx="200"
              cy="200"
              r="112"
              fill="none"
              stroke="#00D9FF"
              strokeWidth="4"
              strokeDasharray="40 14 14 10 64 16"
              className="core-exec-arc"
            />
          </g>

          {/* Core dark glass iris */}
          <circle
            cx="200"
            cy="200"
            r="88"
            fill="rgba(3, 14, 28, 0.86)"
            stroke="#00D9FF"
            strokeWidth="2.5"
          />
          <circle
            cx="200"
            cy="200"
            r="74"
            fill="none"
            stroke="rgba(56, 169, 255, 0.38)"
            strokeWidth="1.2"
            strokeDasharray="4 6"
          />
        </svg>

        <div className="core-center-title">
          <span className="core-wordmark">J.A.R.V.I.S</span>
          <svg className="core-pulse-ecg" viewBox="0 0 120 28" aria-hidden="true">
            <polyline
              fill="none"
              stroke="#00D9FF"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points="0,14 28,14 36,14 42,6 48,22 54,3 60,25 66,10 72,18 78,14 120,14"
            />
          </svg>
          <span className="core-substate">{label}</span>
        </div>
      </div>

      <div className="hologram-pedestal" aria-hidden="true" />
    </div>
  );
}
