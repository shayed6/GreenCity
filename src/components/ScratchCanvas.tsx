import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { Hand } from 'lucide-react';

interface Props {
  width?: number;
  height?: number;
  disabled?: boolean;
  onReveal: () => void;
  revealThreshold?: number;
  children: React.ReactNode;
}

export function ScratchCanvas({
  width = 250,
  height = 176,
  disabled = false,
  onReveal,
  revealThreshold = 42,
  children,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const revealedRef = useRef(false);
  const lastSampleRef = useRef(0);
  const [percent, setPercent] = useState(0);
  const [cleared, setCleared] = useState(false);

  const paintFoil = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';

    // Brushed gold & emerald premium foil gradient
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#f9dc7a');
    grad.addColorStop(0.28, '#e3ad34');
    grad.addColorStop(0.55, '#f8e394');
    grad.addColorStop(0.82, '#c88d19');
    grad.addColorStop(1, '#efd069');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle diagonal metallic sheen lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 10;
    for (let x = -height; x < width + height; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + height * 0.65, height);
      ctx.stroke();
    }

    // Inner dashed decorative frame
    ctx.strokeStyle = 'rgba(6, 62, 43, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.strokeRect(10, 10, width - 20, height - 20);
    ctx.setLineDash([]);

    // Center Bengali instruction
    ctx.fillStyle = '#063e2b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = "700 18px 'Hind Siliguri', sans-serif";
    ctx.fillText('আঙুল দিয়ে ঘষে খুলুন', width / 2, height / 2 - 8);
    ctx.fillStyle = 'rgba(6, 62, 43, 0.72)';
    ctx.font = "600 12px 'Hind Siliguri', sans-serif";
    ctx.fillText('✦ সোনার পুরস্কার অপেক্ষা করছে ✦', width / 2, height / 2 + 18);

    revealedRef.current = false;
    setPercent(0);
    setCleared(false);
  }, [width, height]);

  useEffect(() => {
    paintFoil();
  }, [paintFoil]);

  const completeReveal = useCallback(() => {
    if (revealedRef.current) return;
    revealedRef.current = true;
    setPercent(100);
    setCleared(true);
    onReveal();
  }, [onReveal]);

  const measureScratched = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || revealedRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const now = Date.now();
    if (now - lastSampleRef.current < 90) return;
    lastSampleRef.current = now;

    const { width: cw, height: ch } = canvas;
    const img = ctx.getImageData(0, 0, cw, ch).data;
    let transparent = 0;
    let total = 0;
    const step = 16; // sample stride for snappy mobile performance
    for (let i = 3; i < img.length; i += 4 * step) {
      total += 1;
      if (img[i] < 40) transparent += 1;
    }
    const pct = total > 0 ? Math.min(100, Math.round((transparent / total) * 100)) : 0;
    setPercent(pct);
    if (pct >= revealThreshold) {
      completeReveal();
    }
  }, [completeReveal, revealThreshold]);

  const eraseAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || disabled || revealedRef.current) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * width;
    const y = ((clientY - rect.top) / rect.height) * height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.globalCompositeOperation = 'destination-out';
    const r = 24;
    const brush = ctx.createRadialGradient(x, y, 4, x, y, r);
    brush.addColorStop(0, 'rgba(0,0,0,1)');
    brush.addColorStop(0.75, 'rgba(0,0,0,0.9)');
    brush.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = brush;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    measureScratched();
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (disabled || revealedRef.current) return;
    drawingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    eraseAt(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || disabled || revealedRef.current) return;
    eraseAt(e.clientX, e.clientY);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    measureScratched();
  };

  return (
    <div className="scratch-canvas-shell">
      <div className="scratch-canvas-frame" style={{ width: '100%', maxWidth: width, height }}>
        <div className="scratch-underlay">{children}</div>
        <canvas
          ref={canvasRef}
          className={`scratch-foil ${cleared ? 'is-cleared' : ''}`}
          style={{ width: '100%', height: '100%' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          aria-label="স্ক্র্যাচ কার্ড ঘষে খুলুন"
        />
      </div>
      {!cleared && (
        <div className="scratch-rub-meta">
          <span className="scratch-rub-hint">
            <Hand size={14} /> ঘষা হয়েছে {new Intl.NumberFormat('bn-BD').format(percent)}%
          </span>
          <div className="progress progress-animated scratch-rub-bar">
            <i style={{ width: `${Math.min(100, (percent / revealThreshold) * 100)}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}
