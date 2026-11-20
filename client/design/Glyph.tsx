import { useDirection } from '@radix-ui/react-direction'
import type { ReactNode } from 'react'

/**
 * **The shelf's drawn glyphs** — out of `IconButton` (UX-11A2 item 7, D-1035) so a text `Button` can carry one too:
 * `IconButton`'s icons, and the rocket beside «متاتریدر». 14 px, `currentColor`, `aria-hidden` — a glyph never names
 * its control. Every glyph is symmetric or round but `back`, which points along the line and follows the page.
 */
export type IconName =
  | 'edit' | 'delete' | 'show' | 'hide' | 'copy' | 'detach' | 'like' | 'dislike'
  | 'filter' | 'foldAll' | 'unfoldAll' | 'sync' | 'newestFirst' | 'oldestFirst' | 'back' | 'chart' | 'rocket'

/** Drawn here, as `ThemeIcon` is, rather than an icon dependency; `aria-hidden`, since the button is named by `label`. */
const STROKES: Readonly<Record<IconName, ReactNode>> = {
  edit: (
    <>
      <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
      <path d="m13.5 6.5 4 4" />
    </>
  ),
  delete: (
    <>
      <path d="M4 7h16" />
      <path d="M10 11v6M14 11v6" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M9 7V4h6v3" />
    </>
  ),
  show: (
    <>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  hide: (
    <>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      <path d="M4 4l16 16" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h10" />
    </>
  ),
  // A link broken in two — a card taken out from under another (LIVE-1 AMENDMENT A).
  detach: (
    <>
      <path d="M10 14 8.5 15.5a3 3 0 0 1-4.2-4.2L6 9.6" />
      <path d="m14 10 1.5-1.5a3 3 0 0 1 4.2 4.2L18 14.4" />
      <path d="M8 4v3M4 8h3M16 20v-3M20 16h-3" />
    </>
  ),
  // His two answers to a mentor's tip (MENTOR-1B): «به‌دردبخور بود» and «الان نه» — the same thumb, turned over.
  like: (
    <>
      <path d="M7 11v9H4v-9h3Z" />
      <path d="M7 11l4-7a2 2 0 0 1 3 2l-1 4h5a2 2 0 0 1 2 2.3l-1.2 6a2 2 0 0 1-2 1.7H7" />
    </>
  ),
  dislike: (
    <g transform="rotate(180 12 12)">
      <path d="M7 11v9H4v-9h3Z" />
      <path d="M7 11l4-7a2 2 0 0 1 3 2l-1 4h5a2 2 0 0 1 2 2.3l-1.2 6a2 2 0 0 1-2 1.7H7" />
    </g>
  ),
  // The day bar (UX-10A item 3): every one symmetric about its vertical axis, or round, so an RTL page draws it as is.
  filter: <path d="M3 5h18l-7 8v6l-4 2v-8L3 5Z" />,
  // Two chevrons closing on a line, and the same two opening away from it.
  foldAll: (
    <>
      <path d="m7 3 5 5 5-5M7 21l5-5 5 5" />
      <path d="M4 12h16" />
    </>
  ),
  unfoldAll: (
    <>
      <path d="m7 8 5-5 5 5M7 16l5 5 5-5" />
      <path d="M4 12h16" />
    </>
  ),
  sync: (
    <>
      <path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3" />
      <path d="M18 3v4h-4M6 21v-4h4" />
    </>
  ),
  // The day's order: the widest line where the newest card is — at the top, or at the foot.
  newestFirst: <path d="M4 6h16M7 12h10M10 18h4" />,
  oldestFirst: <path d="M10 6h4M7 12h10M4 18h16" />,
  // «بازگشت» (UX-10A item 5): an arrow to the start edge — drawn for a left-to-right page, turned over on an RTL one.
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  // «متاتریدر», the plan's send (UX-11A2 item 7, his words: "a rocket beside it") — upright, so the same in both directions.
  rocket: (
    <>
      <path d="M12 2.5c2.8 2.3 4.2 5.5 4.2 9.3v4.7H7.8v-4.7c0-3.8 1.4-7 4.2-9.3Z" />
      <circle cx="12" cy="9.5" r="1.6" />
      <path d="M7.8 12.5 5 15.5v3.5l2.8-2.5M16.2 12.5l2.8 3v3.5l-2.8-2.5" />
      <path d="M10.2 19.5 12 21.8l1.8-2.3" />
    </>
  ),
  // «نمایش روی چارت» (UX-10A item 9): a price line over its axes — a chart's own picture, the same in both directions.
  chart: (
    <>
      <path d="M4 4v16h16" />
      <path d="m7 15 4-4 3 3 5-6" />
    </>
  ),
}

/** The one glyph that points along the line of text, so it follows the page's direction (DS law 4). */
const FOLLOWS_DIRECTION: ReadonlySet<IconName> = new Set(['back'])

export function Glyph({ icon }: { icon: IconName }) {
  const rtl = useDirection() === 'rtl'
  const turned = rtl && FOLLOWS_DIRECTION.has(icon)
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {turned ? <g transform="matrix(-1 0 0 1 24 0)">{STROKES[icon]}</g> : STROKES[icon]}
    </svg>
  )
}
