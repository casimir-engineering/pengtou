/**
 * The phone's back button closes what is open on the page before it leaves the page.
 * Each open thing adds one step to the browser's history; going back takes that step and closes it.
 */
const open: Array<() => void> = [];
let skip = 0;

window.addEventListener('popstate', () => {
  if (skip > 0) {
    skip--;
    return;
  }
  open.pop()?.();
});

/** Call when something opens. The returned function is for when it closes some other way. */
export function closeOnBack(close: () => void): () => void {
  history.pushState({ qOpen: open.length + 1 }, '');
  open.push(close);
  return () => {
    const i = open.indexOf(close);
    if (i < 0) return; // back already closed it
    open.splice(i, 1);
    skip++;
    history.back();
  };
}

/** Touch devices: where the back button is the natural way out. */
export const backCloses = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
