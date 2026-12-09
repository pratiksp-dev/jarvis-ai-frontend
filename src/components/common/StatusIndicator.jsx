import React from 'react';

export function StatusIndicator({ tone = 'online', label }) {
  return (
    <span className={`status-indicator status-${tone}`}>
      <span className="status-dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
