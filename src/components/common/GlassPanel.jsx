import React from 'react';

export function GlassPanel({ title, icon, rightSlot, className = '', children }) {
  return (
    <section className={`glass-panel ${className}`}>
      {(title || rightSlot) && (
        <header className="panel-head">
          <div className="panel-head-title">
            {icon}
            <span>{title}</span>
          </div>
          {rightSlot && <div>{rightSlot}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
