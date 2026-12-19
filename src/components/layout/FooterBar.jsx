import React, { useEffect, useState } from 'react';
import { StatusIndicator } from '../common/StatusIndicator.jsx';

export function FooterBar({ online, nodesCount, companion }) {
  const [timeStr, setTimeStr] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
  );

  useEffect(() => {
    const id = setInterval(() => {
      setTimeStr(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
      );
    }, 10000);
    return () => clearInterval(id);
  }, []);

  const subtext = online
    ? nodesCount > 0
      ? `Ready to assist • ${nodesCount} node${nodesCount > 1 ? 's' : ''} synced`
      : 'Ready to assist...'
    : 'Standby mode • Backend unreachable';

  return (
    <footer className="minimal-footer">
      <div className="footer-left-status">
        <StatusIndicator
          tone={online ? 'online' : 'offline'}
          label={online ? 'System Online' : 'System Offline'}
        />
        {companion && companion.code !== 'DESKTOP_COMPANION_DISABLED' && (
          <span
            className="footer-companion-badge"
            title={companion.recoveryGuidance || companion.label}
            aria-label={`Windows Companion Status: ${companion.label}`}
          >
            <StatusIndicator
              tone={companion.tone}
              label={companion.shortLabel}
            />
          </span>
        )}
        <span className="footer-status-sub">{subtext}</span>
      </div>

      <div className="footer-clock-only" aria-label="Current Time">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#00D9FF" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
        <span>{timeStr}</span>
      </div>
    </footer>
  );
}
