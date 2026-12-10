import { t } from '../lib/i18n';
import { setThemeChoice, useTheme, type ThemeChoice } from '../lib/theme';
import { IconMoon, IconSun, IconThemeAuto } from '../icons';

const OPTIONS: [ThemeChoice, typeof IconSun][] = [
  ['auto', IconThemeAuto],
  ['light', IconSun],
  ['dark', IconMoon],
];

const NEXT: Record<ThemeChoice, ThemeChoice> = { auto: 'light', light: 'dark', dark: 'auto' };
const narrow = () => matchMedia('(max-width: 759px)').matches;

/**
 * Three choices side by side in one pill: follow the sun, always light, always dark.
 * On a phone the header has no room for three, so only the current one shows and a tap moves to the next.
 */
export function ThemeButton() {
  const choice = useTheme();
  return (
    <div class="q-theme-pill" role="group" aria-label={t('theme.group')}>
      {OPTIONS.map(([mode, Icon]) => {
        const label = t(('theme.' + mode) as any);
        return (
          <button
            key={mode}
            type="button"
            class="q-theme-pill__opt"
            data-mode={mode}
            aria-pressed={choice === mode}
            aria-label={label}
            data-tip={label}
            data-tip-side="below end"
            onClick={() => (choice !== mode ? setThemeChoice(mode) : narrow() && setThemeChoice(NEXT[mode]))}
          >
            <Icon />
          </button>
        );
      })}
    </div>
  );
}
