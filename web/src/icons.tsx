// The icon set. One style: 20 × 20 grid, 1.5 px round strokes, drawn in the current text colour.
// Size and stroke come from the .q-icon class (styles/controls.css); add "q-icon--sm" or
// "q-icon--fill" through the `class` prop when needed.

import type { ComponentChildren } from 'preact';

export interface IconProps {
  /** Extra class names, e.g. "q-icon--sm". */
  class?: string;
  /** Accessible name. Leave out when the button around the icon is already labelled. */
  title?: string;
}

function Svg(props: IconProps & { children: ComponentChildren; fill?: boolean }) {
  const cls = 'q-icon' + (props.fill ? ' q-icon--fill' : '') + (props.class ? ' ' + props.class : '');
  return (
    <svg
      class={cls}
      viewBox="0 0 20 20"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      role={props.title ? 'img' : undefined}
      aria-label={props.title}
      aria-hidden={props.title ? undefined : 'true'}
      focusable="false"
    >
      {props.children}
    </svg>
  );
}

/** Edit a subject or a name. */
export function IconPencil(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 16l.8-3.6 8.7-8.7a1.4 1.4 0 0 1 2 0l.8.8a1.4 1.4 0 0 1 0 2l-8.7 8.7L4 16z" />
      <path d="M12.3 4.9l2.8 2.8" />
    </Svg>
  );
}

/** "More": open a card in place (turned upside down by CSS when open). */
export function IconChevronDown(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 7.5l5 5 5-5" />
    </Svg>
  );
}

/** Back to the home page (phone header). */
export function IconChevronLeft(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12.5 5l-5 5 5 5" />
    </Svg>
  );
}

/** Send to the next meeting. */
export function IconArrowRight(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 10h12" />
      <path d="M11.5 5.5L16 10l-4.5 4.5" />
    </Svg>
  );
}

/** Back to the backlog. */
export function IconArrowLeft(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M16 10H4" />
      <path d="M8.5 5.5L4 10l4.5 4.5" />
    </Svg>
  );
}

/** Priority star. `filled` for a set priority, outline for "none yet". */
export function IconStar(p: IconProps & { filled?: boolean }) {
  return (
    <Svg {...p} fill={p.filled}>
      <path d="M10 3l1.76 4.57 4.9.27-3.81 3.09 1.26 4.73L10 13l-4.11 2.66 1.26-4.73-3.81-3.09 4.9-.27z" />
    </Svg>
  );
}

/** The "!" as an icon (menus). On cards the mark is the red seal: <span class="q-seal">!</span>. */
export function IconExclamation(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M10 4v7.5" />
      <path d="M10 15.2v.1" />
    </Svg>
  );
}

/** Discussed. */
export function IconCheck(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4.5 10.5l3.5 3.5 7.5-8" />
    </Svg>
  );
}

/** Card menu. */
export function IconDots(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="4.5" cy="10" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="10" cy="10" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="10" r="1.25" fill="currentColor" stroke="none" />
    </Svg>
  );
}

/** Add a picture. */
export function IconImage(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3" y="4" width="14" height="12" rx="2" />
      <circle cx="7.4" cy="8.4" r="1.2" />
      <path d="M3.5 14l4-4 3 3 2.5-2.5 3.5 3.5" />
    </Svg>
  );
}

/** Add. */
export function IconPlus(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M10 4.5v11" />
      <path d="M4.5 10h11" />
    </Svg>
  );
}

/** No priority. */
export function IconMinus(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5.5 10h9" />
    </Svg>
  );
}

/** Sounds are on. */
export function IconSpeakerOn(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3.5 8v4H6l3.5 3V5L6 8H3.5z" />
      <path d="M12.5 7.6a3.4 3.4 0 0 1 0 4.8" />
      <path d="M14.6 5.6a6.2 6.2 0 0 1 0 8.8" />
    </Svg>
  );
}

/** Sounds are off. */
export function IconSpeakerOff(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3.5 8v4H6l3.5 3V5L6 8H3.5z" />
      <path d="M13 8l4 4" />
      <path d="M17 8l-4 4" />
    </Svg>
  );
}

/** Language. */
export function IconGlobe(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="10" cy="10" r="7" />
      <path d="M3 10h14" />
      <path d="M10 3c2.1 1.9 3.2 4.3 3.2 7s-1.1 5.1-3.2 7c-2.1-1.9-3.2-4.3-3.2-7S7.9 4.9 10 3z" />
    </Svg>
  );
}

/** Drag handle (not used on cards, which can be picked up anywhere; kept for lists that need one). */
export function IconGrip(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="7.5" cy="5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12.5" cy="5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="7.5" cy="10" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12.5" cy="10" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="7.5" cy="15" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12.5" cy="15" r="1.1" fill="currentColor" stroke="none" />
    </Svg>
  );
}

/** New person. */
export function IconPersonPlus(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="8" cy="7" r="3" />
      <path d="M2.5 16.5c.6-3 2.7-4.5 5.5-4.5 1.2 0 2.3.3 3.2.8" />
      <path d="M15 11.5v5" />
      <path d="M12.5 14h5" />
    </Svg>
  );
}

/** Close, remove. */
export function IconX(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5.5 5.5l9 9" />
      <path d="M14.5 5.5l-9 9" />
    </Svg>
  );
}

/** Sub-subject: "goes under". */
export function IconNest(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 4.5v5a2 2 0 0 0 2 2h8" />
      <path d="M11.5 8l3.5 3.5-3.5 3.5" />
    </Svg>
  );
}

/** Take a sub-subject out: make it a subject of its own. */
export function IconUnnest(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M15 15.5v-5a2 2 0 0 0-2-2H5" />
      <path d="M8.5 5L5 8.5 8.5 12" />
    </Svg>
  );
}

/** Delete. */
export function IconTrash(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 6h12" />
      <path d="M8 6V4.5h4V6" />
      <path d="M5.5 6l.7 9.5a1 1 0 0 0 1 .9h5.6a1 1 0 0 0 1-.9l.7-9.5" />
      <path d="M8.5 9v4.5" />
      <path d="M11.5 9v4.5" />
    </Svg>
  );
}

/** Theme: always light. */
export function IconSun(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="10" cy="10" r="3.2" />
      <path d="M10 2.8v1.6" />
      <path d="M10 15.6v1.6" />
      <path d="M2.8 10h1.6" />
      <path d="M15.6 10h1.6" />
      <path d="M4.9 4.9l1.1 1.1" />
      <path d="M14 14l1.1 1.1" />
      <path d="M15.1 4.9L14 6" />
      <path d="M6 14l-1.1 1.1" />
    </Svg>
  );
}

/** Theme: always dark. */
export function IconMoon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M16.4 11.7A6.6 6.6 0 1 1 8.3 3.6a5.3 5.3 0 0 0 8.1 8.1z" />
    </Svg>
  );
}

/** Theme: automatic (light by day, dark at night): a disc, half lit. */
export function IconThemeAuto(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="10" cy="10" r="6.6" />
      <path d="M10 3.4a6.6 6.6 0 0 1 0 13.2z" fill="currentColor" stroke="none" />
    </Svg>
  );
}

/** Archive a subject: a box with its lid. */
export function IconArchive(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3.5" y="4" width="13" height="3.5" rx="1" />
      <path d="M4.75 7.5v7.25a1.25 1.25 0 0 0 1.25 1.25h8a1.25 1.25 0 0 0 1.25-1.25V7.5" />
      <path d="M8.25 10.5h3.5" />
    </Svg>
  );
}

/** Bring an archived subject back to its board. */
export function IconRestore(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4.5 8.5h7.25a3.75 3.75 0 0 1 0 7.5H9" />
      <path d="M7.5 5.5l-3 3 3 3" />
    </Svg>
  );
}
