import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Person } from '../types';
import { renderInline, renderMarkdown } from '../lib/markdown';

export function Markdown(props: {
  text: string;
  people: Person[];
  me?: string | null;
  class?: string;
  lang?: string;
  /** Text inside can be selected instead of starting a card drag. */
  nodrag?: boolean;
  onToggleTask?: (index: number) => void;
}) {
  const html = renderMarkdown(props.text, props.people, props.me);
  return (
    <div
      class={'md' + (props.class ? ' ' + props.class : '')}
      lang={props.lang}
      data-nodrag={props.nodrag ? '' : undefined}
      dangerouslySetInnerHTML={{ __html: html }}
      onClick={(e) => {
        const t = e.target as HTMLElement;
        if (t instanceof HTMLInputElement && t.dataset.task != null) {
          e.stopPropagation();
          if (props.onToggleTask) props.onToggleTask(Number(t.dataset.task));
          else e.preventDefault();
          return;
        }
        if (t.closest('a')) e.stopPropagation();
      }}
    />
  );
}

/** The folded card's preview: the start of the description, rendered, three lines high. */
export function MarkdownPreview(props: { text: string; people: Person[]; me?: string | null; lang?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const html = renderMarkdown(props.text, props.people, props.me);
  useLayoutEffect(() => {
    const d = el.current;
    if (d) d.classList.toggle('is-clipped', d.scrollHeight > d.clientHeight + 1);
  }, [html]);
  return (
    <div
      ref={el}
      class="md md--preview"
      lang={props.lang}
      dangerouslySetInnerHTML={{ __html: html }}
      onClick={(e) => {
        const t = e.target as HTMLElement;
        if (t instanceof HTMLInputElement) e.preventDefault();
        if (t.closest('a')) e.stopPropagation();
      }}
    />
  );
}

export function InlineText({ text, people, me }: { text: string; people: Person[]; me?: string | null }) {
  return <span dangerouslySetInnerHTML={{ __html: renderInline(text, people, me) }} />;
}
