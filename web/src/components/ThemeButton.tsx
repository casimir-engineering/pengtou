import { t } from '../lib/i18n';
import { setThemeChoice, useTheme, type ThemeChoice } from '../lib/theme';
import { IconMoon, IconSun, IconThemeAuto } from '../icons';

const NEXT: Record<ThemeChoice, ThemeChoice> = { auto: 'light', light: 'dark', dark: 'auto' };

/** One button: automatic → always light → always dark → automatic. */
export function ThemeButton() {
  const choice = useTheme();
  const label = t(('theme.' + choice) as any);
  return (
    <button
      type="button"
      class="q-iconbtn q-theme"
      data-mode={choice}
      aria-label={label}
      data-tip={label}
      data-tip-side="below end"
      onClick={() => setThemeChoice(NEXT[choice])}
    >
      {choice === 'auto' ? <IconThemeAuto /> : choice === 'light' ? <IconSun /> : <IconMoon />}
    </button>
  );
}
