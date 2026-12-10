// The reader's theme choice and the moving sky. Auto (default) follows the sun; Light and Dark hold
// day or night. Changing the choice plays the sunset or sunrise, accelerated, in 1.5 s.
import { useEffect, useState } from 'preact/hooks';
import { setItem } from './local';
import { applySky, readChoice, skyNow, type RampName, type ThemeChoice } from '../theme/engine';
import { DAWN, DUSK, FLIP, TOKENS } from '../theme/skySource';

export type { ThemeChoice };

const listeners = new Set<() => void>();
const rampOf = (r: RampName) => (r === 'dawn' ? DAWN : DUSK);
let cur = { t: 0, ramp: 'dusk' as RampName };
let anim = 0;
let tick = 0;

export const themeChoice = readChoice;

function target(choice: ThemeChoice): { t: number; ramp: RampName } {
  if (choice === 'light') return { t: 0, ramp: 'dawn' };
  if (choice === 'dark') return { t: 1, ramp: 'dusk' };
  return skyNow();
}

function paint(t: number, ramp: RampName) {
  cur = { t, ramp };
  applySky(TOKENS, rampOf(ramp), t, FLIP);
}

/** Bring the page to where the current choice says, without animation. */
export function applyTheme() {
  if (anim) return;
  const g = target(readChoice());
  paint(g.t, g.ramp);
}

function animateTo(goal: { t: number; ramp: RampName }, auto: boolean) {
  cancelAnimationFrame(anim);
  anim = 0;
  const from = cur.t;
  // going darker plays the sunset, lighter the sunrise backwards; to Auto, the sun's own ramp
  const ramp: RampName = auto ? goal.ramp : goal.t > from ? 'dusk' : 'dawn';
  if (Math.abs(goal.t - from) < 0.001 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    paint(goal.t, goal.ramp);
    return;
  }
  const start = performance.now();
  const step = (now: number) => {
    const p = Math.min(1, (now - start) / 1500);
    const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    if (p < 1) {
      paint(from + (goal.t - from) * e, ramp);
      anim = requestAnimationFrame(step);
    } else {
      anim = 0;
      paint(goal.t, goal.ramp);
    }
  };
  anim = requestAnimationFrame(step);
}

export function setThemeChoice(c: ThemeChoice) {
  setItem('theme', c);
  listeners.forEach((f) => f());
  animateTo(target(c), c === 'auto');
}

export function initTheme() {
  applyTheme();
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && applyTheme());
  // the browser bar colour is read from the stylesheet once it is in
  window.addEventListener('load', applyTheme);
  clearInterval(tick);
  tick = window.setInterval(() => {
    if (document.visibilityState === 'visible' && readChoice() === 'auto') applyTheme();
  }, 20000);
}

export function useTheme(): ThemeChoice {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);
  return readChoice();
}
