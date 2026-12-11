import React from 'react';
import { CoreAnimation } from './CoreAnimation.jsx';

function getGreetingByHour(hour) {
  if (hour < 12) return 'Good Morning!';
  if (hour < 17) return 'Good Afternoon!';
  return 'Good Evening!';
}

export function JarvisCore({
  backendOnline,
  voiceState,
  statusMessage,
  screenInspecting = false,
  pendingApproval,
  approvalBusy,
  clientActions = [],
  onDismissClientActions,
  onApprove,
  onDeny,
  onActivateCore,
}) {
  const greeting = getGreetingByHour(new Date().getHours());
  const contextText = !backendOnline && voiceState === 'IDLE'
    ? 'Backend offline — tap microphone when ready or check connection.'
    : statusMessage;

  return (
    <>
      <CoreAnimation
        backendOnline={backendOnline}
        voiceState={voiceState}
        onActivate={onActivateCore}
      />

      <div className="greeting-block">
        <h2 className="greeting-title">{greeting}</h2>
        <p className="greeting-context">{contextText}</p>
        {screenInspecting && (
          <div className="screen-inspecting-badge" role="status" aria-live="polite">
            <span className="screen-inspecting-dot" aria-hidden="true" />
            <span>Inspecting Screen</span>
          </div>
        )}
        {clientActions.length > 0 && (
          <div className="client-action-bar" role="region" aria-label="Browser Actions">
            {clientActions.map((action, idx) => (
              <a
                key={`${action.url}-${idx}`}
                href={action.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hud-action-btn client-action-btn"
                onClick={onDismissClientActions}
              >
                {action.label || 'Open Link'}
              </a>
            ))}
          </div>
        )}
      </div>

      {pendingApproval && (
        <div className="approval-gate-card" role="region" aria-label="Action Approval Required">
          <div className="approval-gate-head">
            <span className="approval-gate-badge">Approval Required</span>
            <span className="approval-gate-tool">Say &ldquo;Yes&rdquo; or &ldquo;No&rdquo;</span>
          </div>
          <p className="approval-gate-summary">{pendingApproval.actionSummary}</p>
          <div className="approval-gate-actions">
            <button
              type="button"
              className="hud-action-btn approval-approve-btn"
              disabled={approvalBusy}
              onClick={() => onApprove?.(pendingApproval.id)}
            >
              {approvalBusy ? 'Executing...' : 'Approve'}
            </button>
            <button
              type="button"
              className="hud-action-btn approval-deny-btn"
              disabled={approvalBusy}
              onClick={() => onDeny?.(pendingApproval.id)}
            >
              Deny
            </button>
          </div>
        </div>
      )}
    </>
  );
}
