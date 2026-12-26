import { useEffect, useState } from 'react';

interface CoinPiece {
  id: number;
  left: number;
  delay: number;
  duration: number;
  size: number;
  drift: number;
  spin: number;
}

const PIECES: CoinPiece[] = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  left: 6 + ((i * 5.2) % 88),
  delay: (i % 6) * 0.09,
  duration: 1.45 + (i % 4) * 0.24,
  size: 20 + (i % 3) * 7,
  drift: ((i % 2 === 0 ? 1 : -1) * (16 + (i % 4) * 11)),
  spin: (i % 2 === 0 ? 1 : -1) * (240 + (i % 3) * 120),
}));

export function CoinRain({ trigger, amountLabel }: { trigger: number; amountLabel?: string }) {
  const [activeKey, setActiveKey] = useState(0);

  useEffect(() => {
    if (!trigger) return;
    setActiveKey(trigger);
    const id = window.setTimeout(() => {
      setActiveKey((prev) => (prev === trigger ? 0 : prev));
    }, 2400);
    return () => window.clearTimeout(id);
  }, [trigger]);

  if (!activeKey) return null;

  return (
    <div className="coin-rain-layer" key={activeKey} aria-hidden="true">
      {amountLabel && <div className="coin-rain-burst">{amountLabel}</div>}
      {PIECES.map((c) => (
        <span
          key={c.id}
          className="coin-drop"
          style={
            {
              left: `${c.left}%`,
              width: `${c.size}px`,
              height: `${c.size}px`,
              animationDelay: `${c.delay}s`,
              animationDuration: `${c.duration}s`,
              '--coin-drift': `${c.drift}px`,
              '--coin-spin': `${c.spin}deg`,
            } as React.CSSProperties
          }
        >
          ৳
        </span>
      ))}
    </div>
  );
}
