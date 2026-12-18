import React, { useEffect, useState } from 'react';
import { HexBackground } from '../layout/HexBackground.jsx';

export function UnlockScreen({
  passcodeConfigured,
  locked,
  retryAfterSeconds,
  busy,
  error,
  notice,
  onLogin,
  onSetupPasscode,
}) {
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [localError, setLocalError] = useState('');
  const [countdown, setCountdown] = useState(retryAfterSeconds || 0);

  useEffect(() => {
    setCountdown(retryAfterSeconds || 0);
  }, [retryAfterSeconds, locked]);

  useEffect(() => {
    if (countdown <= 0) return undefined;
    const id = setInterval(() => {
      setCountdown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [countdown]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');

    if (!passcodeConfigured) {
      if (passcode.trim().length < 6) {
        setLocalError('Passcode must be at least 6 characters.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setLocalError('Passcodes do not match.');
        return;
      }
      const res = await onSetupPasscode(passcode);
      if (res?.ok) {
        setPasscode('');
        setConfirmPasscode('');
      }
      return;
    }

    if (!passcode.trim()) {
      setLocalError('Enter your operator passcode.');
      return;
    }
    const res = await onLogin(passcode);
    if (res?.ok) {
      setPasscode('');
    }
  };

  const displayError = localError || error;
  const isLockedOut = Boolean(locked && countdown > 0);

  return (
    <div className="voice-shell unlock-shell">
      <HexBackground />
      <div className="hud-frame-top-line" aria-hidden="true" />

      <main className="unlock-center-stage">
        <section className="unlock-card" aria-label="Tejas Operator Authentication">
          <div className="unlock-brand">
            <svg className="brand-logo-svg" viewBox="0 0 48 48" aria-hidden="true">
              <circle cx="24" cy="24" r="20" fill="none" stroke="#00D9FF" strokeWidth="2.5" strokeDasharray="24 8" />
              <circle cx="24" cy="24" r="14" fill="rgba(0,217,255,0.12)" stroke="#38A9FF" strokeWidth="2" />
              <circle cx="24" cy="24" r="5.5" fill="#00D9FF" />
            </svg>
            <div>
              <h1 className="brand-name">J.A.R.V.I.S</h1>
              <p className="brand-tagline">
                {passcodeConfigured ? 'Operator Console Locked' : 'Initialize Operator Security'}
              </p>
            </div>
          </div>

          {notice && (
            <div className="state-box" role="status">
              {notice}
            </div>
          )}

          <p className="unlock-subtitle">
            {passcodeConfigured
              ? 'Enter your operator passcode to establish an authenticated session.'
              : 'Create a 6–64 character operator passcode to protect this Tejas instance.'}
          </p>

          <form onSubmit={handleSubmit} className="unlock-form">
            <label className="unlock-label" htmlFor="tejas-passcode-input">
              {passcodeConfigured ? 'Operator Passcode' : 'New Operator Passcode'}
            </label>
            <input
              id="tejas-passcode-input"
              type="password"
              className="hud-text-input unlock-input"
              autoComplete={passcodeConfigured ? 'current-password' : 'new-password'}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={passcodeConfigured ? 'Enter passcode' : 'Minimum 6 characters'}
              disabled={busy || isLockedOut}
              autoFocus
            />

            {!passcodeConfigured && (
              <>
                <label className="unlock-label" htmlFor="tejas-passcode-confirm">
                  Confirm Passcode
                </label>
                <input
                  id="tejas-passcode-confirm"
                  type="password"
                  className="hud-text-input unlock-input"
                  autoComplete="new-password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Re-enter passcode"
                  disabled={busy}
                />
              </>
            )}

            {isLockedOut && (
              <div className="state-box error" role="alert">
                Too many failed attempts. Retry in {countdown}s.
              </div>
            )}

            {displayError && !isLockedOut && (
              <div className="state-box error" role="alert">
                {displayError}
              </div>
            )}

            <button
              type="submit"
              className="hud-action-btn unlock-submit-btn"
              disabled={busy || isLockedOut}
            >
              {busy
                ? 'Verifying...'
                : passcodeConfigured
                  ? 'Unlock Console'
                  : 'Set Passcode & Unlock'}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
