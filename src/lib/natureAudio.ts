const SOUND_PREF_KEY = 'gc_nature_sound';
const SOUND_EVENT_NAME = 'gc-sound-pref';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function isNatureSoundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_PREF_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setNatureSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? 'on' : 'off');
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<boolean>(SOUND_EVENT_NAME, { detail: enabled }));
  }
}

export function subscribeSoundPreference(listener: (enabled: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = (ev: Event) => {
    const detail = (ev as CustomEvent<boolean>).detail;
    listener(typeof detail === 'boolean' ? detail : isNatureSoundEnabled());
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === SOUND_PREF_KEY) {
      listener(ev.newValue !== 'off');
    }
  };
  window.addEventListener(SOUND_EVENT_NAME, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(SOUND_EVENT_NAME, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

/** Bright double bell chime when collecting coins. */
export function playCoinSound(): void {
  if (!isNatureSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = [
    { offset: 0, hz: 987.77, dur: 0.24, peak: 0.065 }, // B5
    { offset: 0.08, hz: 1318.51, dur: 0.42, peak: 0.075 }, // E6
  ];
  for (const n of notes) {
    const t = now + n.offset;
    const osc = ctx.createOscillator();
    const over = ctx.createOscillator();
    const gain = ctx.createGain();
    const overGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(n.hz, t);
    over.type = 'triangle';
    over.frequency.setValueAtTime(n.hz * 2, t);
    overGain.gain.value = 0.12;

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(n.peak, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + n.dur);

    osc.connect(gain);
    over.connect(overGain);
    overGain.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    over.start(t);
    osc.stop(t + n.dur + 0.03);
    over.stop(t + n.dur + 0.03);
  }
}

/** Crisp uplifting major triad when a quiz answer is correct. */
export function playQuizCorrectSound(): void {
  if (!isNatureSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const chord = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
  chord.forEach((hz, idx) => {
    const t = now + idx * 0.065;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = idx === chord.length - 1 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(hz, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.06, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + (idx === chord.length - 1 ? 0.5 : 0.28));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.52);
  });
}

/** Gentle low two-note cue when a quiz answer is incorrect. */
export function playQuizWrongSound(): void {
  if (!isNatureSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = [
    { offset: 0, startHz: 293.66, endHz: 261.63, dur: 0.2 },
    { offset: 0.14, startHz: 220.0, endHz: 196.0, dur: 0.28 },
  ];
  for (const n of notes) {
    const t = now + n.offset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(n.startHz, t);
    osc.frequency.exponentialRampToValueAtTime(n.endHz, t + n.dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.055, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + n.dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + n.dur + 0.03);
  }
}

function playSoftNoiseBurst(ctx: AudioContext, start: number, duration: number, freq: number, gainPeak: number): void {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.sin((i / sampleCount) * Math.PI);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(freq, start);
  filter.frequency.exponentialRampToValueAtTime(freq * 1.4, start + duration);
  filter.Q.value = 1.6;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(gainPeak, start + duration * 0.25);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start(start);
  source.stop(start + duration + 0.02);
}

/** Gentle water trickle + soft droplet plinks when watering a virtual tree. */
export function playWaterSound(): void {
  if (!isNatureSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  playSoftNoiseBurst(ctx, now, 0.55, 1100, 0.055);
  playSoftNoiseBurst(ctx, now + 0.14, 0.45, 1650, 0.04);

  const drops = [
    { offset: 0.04, startHz: 780, endHz: 1120, peak: 0.055 },
    { offset: 0.16, startHz: 920, endHz: 1340, peak: 0.05 },
    { offset: 0.3, startHz: 690, endHz: 1020, peak: 0.048 },
    { offset: 0.44, startHz: 1040, endHz: 1480, peak: 0.04 },
  ];

  for (const drop of drops) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const t = now + drop.offset;
    osc.frequency.setValueAtTime(drop.startHz, t);
    osc.frequency.exponentialRampToValueAtTime(drop.endHz, t + 0.11);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(drop.peak, t + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.16);
  }
}

/** Soft earthy seed-planting chime. */
export function playPlantSound(): void {
  if (!isNatureSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  playSoftNoiseBurst(ctx, now, 0.22, 420, 0.05);

  const notes = [392.0, 523.25, 659.25];
  notes.forEach((hz, idx) => {
    const t = now + 0.08 + idx * 0.09;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(hz, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.045, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.34);
  });
}

/** Warm pentatonic nature chime + breeze swell when harvesting a mature tree. */
export function playHarvestSound(): void {
  if (!isNatureSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  playSoftNoiseBurst(ctx, now, 0.75, 950, 0.032);

  const chimeNotes = [523.25, 659.25, 783.99, 987.77, 1046.5];
  chimeNotes.forEach((hz, idx) => {
    const t = now + idx * 0.085;
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(hz, t);
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(hz * 2, t);

    const overGain = ctx.createGain();
    overGain.gain.value = 0.14;

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.06, t + 0.022);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.92);

    osc.connect(gain);
    overtone.connect(overGain);
    overGain.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    overtone.start(t);
    osc.stop(t + 0.95);
    overtone.stop(t + 0.95);
  });
}
