// Tiny synthesized sounds (no audio assets, so nothing to load under the CSP).

let ctx: AudioContext | null = null;
let muted = (() => {
  try {
    return localStorage.getItem('ll-muted') === '1';
  } catch {
    return false;
  }
})();

export const isMuted = () => muted;
export const setMuted = (m: boolean) => {
  muted = m;
  try {
    localStorage.setItem('ll-muted', m ? '1' : '0');
  } catch {
    // storage may be unavailable
  }
};

const audio = (): AudioContext | null => {
  if (muted) return null;
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
};

const tone = (freq: number, start: number, dur: number, vol: number, type: OscillatorType = 'sine') => {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + start;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
};

// pentatonic steps so the string "sings" as you draw
const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];

export const pluck = (step: number) => {
  tone(SCALE[step % SCALE.length]!, 0, 0.18, 0.05, 'triangle');
};

export const unpluck = () => tone(392, 0, 0.1, 0.03, 'triangle');

export const chime = (golden = false) => {
  const notes = golden ? [783.99, 987.77, 1174.66, 1567.98, 1975.53] : [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, i) => tone(n, i * 0.12, 1.4, 0.07));
};

export const buzz = () => {
  tone(180, 0, 0.18, 0.05, 'sawtooth');
};

export const haptic = (ms = 6) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // not supported
  }
};
