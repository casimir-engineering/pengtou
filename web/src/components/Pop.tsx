import type { ComponentChildren, JSX } from 'preact';

export interface PopRow {
  key: string;
  content?: ComponentChildren;
  sep?: boolean;
}

/** Suggestions or choices floating next to a field. Picking keeps the focus in the field. */
export function Pop(props: {
  rows: PopRow[];
  active: number;
  onPick: (key: string) => void;
  label?: string;
  empty?: string;
  style?: JSX.CSSProperties;
  up?: boolean;
}) {
  let i = -1;
  return (
    <div class={'q-pop' + (props.up ? ' q-pop--up' : '')} role="listbox" style={props.style} onMouseDown={(e) => e.preventDefault()}>
      {props.label && <div class="q-pop__label">{props.label}</div>}
      {props.rows.map((r) => {
        if (r.sep) return <div class="q-pop__sep" key={r.key} />;
        i++;
        const on = i === props.active;
        return (
          <button
            type="button"
            key={r.key}
            role="option"
            aria-selected={on}
            class={'q-pop__item' + (on ? ' q-pop__item--active' : '')}
            onClick={() => props.onPick(r.key)}
          >
            {r.content}
          </button>
        );
      })}
      {!props.rows.length && props.empty && <div class="q-pop__empty">{props.empty}</div>}
    </div>
  );
}

/** The typed part of a suggestion in bold. */
export function Match({ text, query, lang }: { text: string; query: string; lang?: string }) {
  const i = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (i < 0) return <span class="q-pop__text" lang={lang}>{text}</span>;
  return (
    <span class="q-pop__text" lang={lang}>
      {text.slice(0, i)}
      <span class="q-pop__match">{text.slice(i, i + query.length)}</span>
      {text.slice(i + query.length)}
    </span>
  );
}
