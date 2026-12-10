// Sound cues: a wooden token being handled on a table. Synthesised with Web Audio, no audio files.
//
//   pick  a token lifted off the table          (a card is picked up)
//   drop  a token set down: a soft thunk        (a card is dropped on a board)
//   send  a token slid across and stopped       (the arrow: sent to the other board)
//   nest  a token set on another token: a clack (a card dropped on a card)
//   undo  a token drawn back                    (Undo in the toast)
//
// Each is under 180 ms and quiet. Call initSound() once at start-up; the audio context is only
// created and resumed from inside a user gesture, and everything is a no-op without Web Audio.

export type SoundName = 'pick' | 'drop' | 'send' | 'nest' | 'undo';

const MUTED_KEY = 'szq:muted';
const MASTER = 0.5;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = readMuted();
let armed = false;
const lastPlayed: Partial<Record<SoundName, number>> = {};
const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

function contextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  return w.AudioContext || w.webkitAudioContext || null;
}

/** Runs inside a user gesture: make the context if needed and wake it up. */
function unlock(): void {
  if (muted) return;
  try {
    if (!ctx) {
      const Ctx = contextClass();
      if (!Ctx) return;
      ctx = new Ctx({ latencyHint: 'interactive' });
      master = ctx.createGain();
      master.gain.value = MASTER;
      master.connect(ctx.destination);
    }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch {
    ctx = null;
    master = null;
  }
}

/** Call once. Sounds become available after the reader's first tap, click or key press. */
export function initSound(): void {
  if (armed || typeof window === 'undefined') return;
  armed = true;
  const opts = { capture: true, passive: true } as AddEventListenerOptions;
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
    window.addEventListener(type, unlock, opts);
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  try {
    localStorage.setItem(MUTED_KEY, value ? '1' : '0');
  } catch {
    /* private mode: the choice lasts for this visit */
  }
  if (!value) unlock(); // the toggle itself is a gesture
}

export function play(name: SoundName): void {
  if (muted || !ctx || !master) return;
  try {
    if (ctx.state !== 'running') {
      void ctx.resume().catch(() => {});
      return; // not awake yet: skip rather than play late
    }
    const now = ctx.currentTime;
    const last = lastPlayed[name];
    if (last !== undefined && now - last < 0.05) return;
    lastPlayed[name] = now;
    renderSound(ctx, master, name, now + 0.004, Math.random);
  } catch {
    /* a missed sound is never worth an error */
  }
}

// ---- Synthesis ------------------------------------------------------------------------------

type Rand = () => number;

function noiseBuffer(ac: BaseAudioContext): AudioBuffer {
  let buf = noiseCache.get(ac);
  if (!buf) {
    const n = Math.floor(ac.sampleRate * 0.25);
    buf = ac.createBuffer(1, n, ac.sampleRate);
    const data = buf.getChannelData(0);
    // Fixed seed: the grain of the "wood" is the same every time, only pitch and level vary.
    let s = 0x2f6e2b1;
    for (let i = 0; i < n; i++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      data[i] = ((s >>> 0) / 0xffffffff) * 2 - 1;
    }
    noiseCache.set(ac, buf);
  }
  return buf;
}

/** One resonance of the object: a sine that rings down. `from` lets the pitch settle from above. */
function mode(
  ac: BaseAudioContext, out: AudioNode, t: number,
  freq: number, level: number, ring: number, from?: number,
): void {
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = 'sine';
  if (from) {
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + 0.018);
  } else {
    osc.frequency.setValueAtTime(freq, t);
  }
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.0015);
  g.gain.exponentialRampToValueAtTime(0.0004, t + ring);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + ring + 0.01);
}

/** Contact and friction: filtered noise with a short envelope; the filter can sweep. */
function grain(
  ac: BaseAudioContext, out: AudioNode, t: number,
  o: { type: BiquadFilterType; freq: number; to?: number; q: number; level: number; attack: number; length: number },
): void {
  const src = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  src.buffer = noiseBuffer(ac);
  f.type = o.type;
  f.Q.value = o.q;
  f.frequency.setValueAtTime(o.freq, t);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.length);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(o.level, t + o.attack);
  g.gain.exponentialRampToValueAtTime(0.0004, t + o.length);
  src.connect(f);
  f.connect(g);
  g.connect(out);
  src.start(t);
  src.stop(t + o.length + 0.01);
}

/**
 * Schedules one sound on any audio context (the live one, or an offline one when tuning).
 * `rand` gives the small natural variation between two plays; pass () => 0.5 for none.
 */
export function renderSound(
  ac: BaseAudioContext, out: AudioNode, name: SoundName, t: number, rand: Rand = () => 0.5,
): void {
  const pitch = 1 + (rand() - 0.5) * 0.07;
  const level = 1 + (rand() - 0.5) * 0.2;
  const bus = ac.createGain();
  bus.gain.value = level;
  // Take the edge off: wood has little above a few kHz.
  const soft = ac.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.value = 5200;
  soft.Q.value = 0.5;
  bus.connect(soft);
  soft.connect(out);

  switch (name) {
    case 'pick':
      // Lifted: light and short, the table barely answers.
      grain(ac, bus, t, { type: 'bandpass', freq: 2300 * pitch, q: 0.9, level: 0.2, attack: 0.002, length: 0.022 });
      mode(ac, bus, t, 940 * pitch, 0.24, 0.05);
      mode(ac, bus, t, 1530 * pitch, 0.12, 0.032);
      mode(ac, bus, t, 410 * pitch, 0.13, 0.06);
      break;

    case 'drop':
      // Set down: the contact, then the table's low body under the token's own knock.
      grain(ac, bus, t, { type: 'lowpass', freq: 1500, q: 0.6, level: 0.22, attack: 0.001, length: 0.016 });
      mode(ac, bus, t, 172 * pitch, 0.3, 0.15, 235 * pitch);
      mode(ac, bus, t, 318 * pitch, 0.17, 0.1);
      mode(ac, bus, t, 612 * pitch, 0.12, 0.06);
      mode(ac, bus, t, 1180 * pitch, 0.06, 0.028);
      break;

    case 'send':
      // Slid across: a breath of friction rising, then it stops against the others.
      grain(ac, bus, t, { type: 'bandpass', freq: 520 * pitch, to: 1500 * pitch, q: 1.1, level: 0.34, attack: 0.05, length: 0.115 });
      grain(ac, bus, t, { type: 'bandpass', freq: 2600, to: 3400, q: 0.7, level: 0.05, attack: 0.05, length: 0.1 });
      mode(ac, bus, t + 0.108, 690 * pitch, 0.2, 0.06);
      mode(ac, bus, t + 0.108, 262 * pitch, 0.2, 0.065, 320 * pitch);
      break;

    case 'nest':
      // Wood on wood: a brighter clack, with a little of the table underneath.
      grain(ac, bus, t, { type: 'bandpass', freq: 2900, q: 0.8, level: 0.2, attack: 0.001, length: 0.012 });
      mode(ac, bus, t, 760 * pitch, 0.28, 0.075);
      mode(ac, bus, t, 1290 * pitch, 0.16, 0.05);
      mode(ac, bus, t, 2050 * pitch, 0.07, 0.026);
      mode(ac, bus, t + 0.004, 228 * pitch, 0.2, 0.1, 270 * pitch);
      break;

    case 'undo':
      // Drawn back: the slide in reverse, falling, and a soft arrival.
      grain(ac, bus, t, { type: 'bandpass', freq: 1250 * pitch, to: 520 * pitch, q: 1.1, level: 0.2, attack: 0.02, length: 0.075 });
      mode(ac, bus, t + 0.062, 470 * pitch, 0.24, 0.075);
      mode(ac, bus, t + 0.062, 236 * pitch, 0.2, 0.085);
      break;
  }
}
