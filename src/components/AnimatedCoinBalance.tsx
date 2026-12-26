import { useEffect, useRef, useState } from 'react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function useAnimatedCoinValue(target: number, pulseKey = 0, durationMs = 680) {
  const [display, setDisplay] = useState<number>(target);
  const [popping, setPopping] = useState(false);
  const [gainLabel, setGainLabel] = useState<number | null>(null);
  const prevTargetRef = useRef<number>(target);
  const rafRef = useRef<number | null>(null);
  const popTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const prev = prevTargetRef.current;
    const diff = target - prev;
    prevTargetRef.current = target;

    if (Math.abs(diff) < 0.0001) {
      setDisplay(target);
      return;
    }

    const reduced = prefersReducedMotion();
    if (diff > 0) {
      setGainLabel(Math.round(diff * 100) / 100);
      if (!reduced) {
        setPopping(false);
        // Re-trigger pop on next frame so consecutive earns always animate.
        const restart = window.requestAnimationFrame(() => setPopping(true));
        if (popTimerRef.current) window.clearTimeout(popTimerRef.current);
        popTimerRef.current = window.setTimeout(() => {
          setPopping(false);
          setGainLabel(null);
        }, 1050);
        if (reduced) {
          window.cancelAnimationFrame(restart);
        }
      } else {
        if (popTimerRef.current) window.clearTimeout(popTimerRef.current);
        popTimerRef.current = window.setTimeout(() => setGainLabel(null), 1050);
      }
    }

    if (reduced) {
      setDisplay(target);
      return;
    }

    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    const startVal = prev;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = startVal + diff * eased;
      setDisplay(t >= 1 ? target : current);
      if (t < 1) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };
    rafRef.current = window.requestAnimationFrame(step);

    return () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [target, durationMs]);

  useEffect(() => {
    if (!pulseKey || prefersReducedMotion()) return;
    setPopping(false);
    const id = window.requestAnimationFrame(() => setPopping(true));
    if (popTimerRef.current) window.clearTimeout(popTimerRef.current);
    popTimerRef.current = window.setTimeout(() => setPopping(false), 900);
    return () => window.cancelAnimationFrame(id);
  }, [pulseKey]);

  useEffect(() => () => {
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    if (popTimerRef.current) window.clearTimeout(popTimerRef.current);
  }, []);

  return { display, popping, gainLabel };
}

export function formatBnCoin(n: number, minFrac = 2): string {
  return new Intl.NumberFormat('bn-BD', {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: 2,
  }).format(n);
}

export function splitBnCoin(n: number): { whole: string; frac: string } {
  const fixed = Number(n || 0).toFixed(2);
  const [w, f] = fixed.split('.');
  const bnWhole = new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 0 }).format(Number(w));
  const map: Record<string, string> = {
    '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪',
    '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯',
  };
  const bnFrac = (f || '00').replace(/[0-9]/g, (d) => map[d] || d);
  return { whole: bnWhole, frac: bnFrac };
}
