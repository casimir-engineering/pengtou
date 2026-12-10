import { IconMinus, IconStar } from '../icons';
import { t } from '../lib/i18n';

export const prioLabel = (p: number) => t(('prio.' + Math.max(0, Math.min(4, p))) as any);

/** ★ / ★★ / ★★★ or the red seal. */
export function PrioMark({ value }: { value: number }) {
  if (value >= 4) return <span class="q-seal">!</span>;
  if (value <= 0) return null;
  return (
    <span class="q-stars">
      {Array.from({ length: value }, (_, i) => (
        <IconStar key={i} filled />
      ))}
    </span>
  );
}

/** Five choices in a row: used alone as a popover and as the first row of the card menu. */
export function PrioRow({ value, onChange }: { value: number; onChange: (p: number) => void }) {
  return (
    <div class="q-prio-row" role="radiogroup" aria-label={t('prio.label')}>
      {[0, 1, 2, 3, 4].map((p) => (
        <button
          type="button"
          key={p}
          role="radio"
          aria-checked={p === value}
          aria-label={prioLabel(p)}
          data-tip={prioLabel(p)}
          class={'q-prio-row__opt' + (p === value ? ' q-prio-row__opt--on' : '')}
          onClick={(e) => {
            e.stopPropagation();
            onChange(p);
          }}
        >
          {p === 0 ? <IconMinus /> : <PrioMark value={p} />}
        </button>
      ))}
    </div>
  );
}
