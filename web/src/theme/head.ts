// Runs inline in <head>, before the stylesheet: the first frame is already in the right colours.
import { applySky, readChoice, skyNow } from './engine';
import { DAWN, DUSK, FLIP, TOKENS } from './skySource';

const choice = readChoice();
if (choice === 'auto') {
  const s = skyNow();
  applySky(TOKENS, s.ramp === 'dawn' ? DAWN : DUSK, s.t, FLIP);
} else {
  document.documentElement.setAttribute('data-theme', choice);
  document.documentElement.style.colorScheme = choice;
}
