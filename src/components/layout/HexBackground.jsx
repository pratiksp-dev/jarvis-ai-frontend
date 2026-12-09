import React from 'react';

const GLOWING_CELLS = [
  { points: '104,132 134,115 164,132 164,166 134,183 104,166', delay: '0s' },
  { points: '164,200 194,183 224,200 224,234 194,251 164,234', delay: '1.8s' },
  { points: '1004,166 1034,149 1064,166 1064,200 1034,217 1004,200', delay: '0.9s' },
  { points: '1064,268 1094,251 1124,268 1124,302 1094,319 1064,302', delay: '2.7s' },
  { points: '224,438 254,421 284,438 284,472 254,489 224,472', delay: '3.4s' },
  { points: '944,472 974,455 1004,472 1004,506 974,523 944,506', delay: '1.2s' },
];

const PARTICLES = [
  { left: '12%', top: '24%', delay: '0s' },
  { left: '22%', top: '68%', delay: '2.1s' },
  { left: '34%', top: '18%', delay: '4.3s' },
  { left: '68%', top: '22%', delay: '1.4s' },
  { left: '81%', top: '58%', delay: '3.2s' },
  { left: '89%', top: '31%', delay: '5.1s' },
  { left: '18%', top: '82%', delay: '2.8s' },
  { left: '76%', top: '80%', delay: '0.7s' },
];

export function HexBackground() {
  return (
    <div className="hex-bg-layer" aria-hidden="true">
      <div className="bg-breathing-aura" />

      <svg className="hex-bg-svg" viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id="jarvisHexGrid" width="60" height="104" patternUnits="userSpaceOnUse">
            <path
              d="M30 0 L60 17.3 L60 52 L30 69.3 L0 52 L0 17.3 Z M30 69.3 L30 104 M60 52 L90 69.3 M0 52 L-30 69.3"
              fill="none"
              stroke="rgba(0, 217, 255, 0.16)"
              strokeWidth="1"
            />
          </pattern>
        </defs>

        <rect width="1200" height="720" fill="url(#jarvisHexGrid)" />

        {GLOWING_CELLS.map((cell, idx) => (
          <polygon
            key={idx}
            points={cell.points}
            className="hex-cell-glow"
            style={{ animationDelay: cell.delay }}
          />
        ))}
      </svg>

      {PARTICLES.map((p, idx) => (
        <span
          key={idx}
          className="ambient-particle"
          style={{ left: p.left, top: p.top, animationDelay: p.delay }}
        />
      ))}
    </div>
  );
}
