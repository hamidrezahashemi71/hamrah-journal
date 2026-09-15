import { useDirection } from '@radix-ui/react-direction'

/**
 * **An arrow that points the way the screen runs** — PHASE4 spec Part E, PHASE3 spec §6.
 *
 * `←` and `→` are not bidi-mirrored characters, so in a right-to-left page a literal `←` on "previous month"
 * pointed at the *next* month's button. The arrow is named by where it leads in reading order, and the glyph
 * is chosen from Radix's `useDirection()` — the same one value that sets `<html dir>` (D-145), so the arrow and
 * the layout cannot disagree.
 *
 * `aria-hidden`: every button that shows one already has its own label; a screen reader has no use for a glyph.
 */
export function Arrow({ towards }: { towards: 'start' | 'end' }) {
  const rtl = useDirection() === 'rtl'
  // The start edge is the left in a left-to-right page and the right in a right-to-left one.
  const glyph = (towards === 'start') !== rtl ? '←' : '→'
  return <span aria-hidden="true">{glyph}</span>
}
