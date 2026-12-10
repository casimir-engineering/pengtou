import { dismissToast, useToasts } from '../lib/toast';

/** The latest message at the bottom of the screen (one at a time). */
export function Toast() {
  const toasts = useToasts();
  const it = toasts[toasts.length - 1];
  if (!it) return null;
  return (
    <div class="q-toast" role="status" key={it.id}>
      <span class="q-toast__text">{it.text}</span>
      {it.action && (
        <button
          type="button"
          class="q-toast__action"
          onClick={() => {
            dismissToast(it.id);
            it.onAction?.();
          }}
        >
          {it.action}
        </button>
      )}
    </div>
  );
}
