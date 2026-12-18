import React, { useEffect, useState } from 'react';

export function Header({
  showSettings,
  onToggleSettings,
  isOverlay = false,
  canLogout = false,
  onLogout,
}) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  const openMiniOverlay = () => {
    if (typeof window === 'undefined') return;
    const width = 360;
    const height = 255;
    const left = Math.max(0, (window.screen?.availWidth || 1280) - width - 24);
    const top = Math.max(0, (window.screen?.availHeight || 720) - height - 24);
    window.open(
      '/?mode=overlay',
      'tejas-overlay',
      `popup=yes,width=${width},height=${height},left=${left},top=${top}`,
    );
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Ignore if browser blocks programmatic fullscreen
    }
  };

  return (
    <header className="minimal-header">
      <div className="brand-lockup">
        <svg className="brand-logo-svg" viewBox="0 0 48 48" aria-hidden="true">
          <circle cx="24" cy="24" r="20" fill="none" stroke="#00D9FF" strokeWidth="2.5" strokeDasharray="24 8" />
          <circle cx="24" cy="24" r="14" fill="rgba(0,217,255,0.12)" stroke="#38A9FF" strokeWidth="2" />
          <circle cx="24" cy="24" r="5.5" fill="#00D9FF" />
        </svg>
        <div>
          <h1 className="brand-name">J.A.R.V.I.S</h1>
          <p className="brand-tagline">Your Personal AI Assistant</p>
        </div>
      </div>

      <div className="header-right-actions">
        {!isOverlay && (
          <button
            type="button"
            className="icon-action-btn"
            onClick={openMiniOverlay}
            aria-label="Open Mini Overlay"
            title="Open Mini Overlay"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <rect x="12" y="11" width="7" height="7" rx="1" fill="currentColor" fillOpacity="0.25" />
            </svg>
          </button>
        )}

        {!isOverlay && (
          <button
            type="button"
            className={`icon-action-btn ${isFullscreen ? 'active' : ''}`}
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
        >
          {isFullscreen ? (
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="4 14 10 14 10 20" />
              <polyline points="20 10 14 10 14 4" />
              <line x1="14" y1="10" x2="21" y2="3" />
              <line x1="3" y1="21" x2="10" y2="14" />
            </svg>
          ) : (
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="15 3 21 3 21 9" />
              <polyline points="9 21 3 21 3 15" />
              <line x1="21" y1="3" x2="14" y2="10" />
              <line x1="3" y1="21" x2="10" y2="14" />
            </svg>
          )}
          </button>
        )}

        {!isOverlay && canLogout && (
          <button
            type="button"
            className="icon-action-btn"
            onClick={onLogout}
            aria-label="Lock Console"
            title="Lock Console"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="11" width="18" height="11" rx="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </button>
        )}

        {!isOverlay && (
          <button
            type="button"
            className={`icon-action-btn ${showSettings ? 'active' : ''}`}
            onClick={onToggleSettings}
            aria-label="Settings"
            title="Settings"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
          </button>
        )}
      </div>
    </header>
  );
}
