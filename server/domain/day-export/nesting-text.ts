import { threadCards } from '../../../shared/attach/thread.ts'
import type { Card } from '../../../shared/schemas/card.ts'

/**
 * **The cards of `day.md` as the day reads them — each card, then the cards drawn under it as a quote inside it**
 * (LIVE-1 AMENDMENT A, ruling 5c: the AI export carries an attach as parent/child STRUCTURE, not a line reference).
 * The order is the time's, whatever he moved in the list (D-1180), and the nesting `threadCards`', the feed's own; a child's whole section — heading, facts, text, images, history — is a
 * blockquote one level deeper than its parent's, at its true depth (the feed caps its indent at two, the file does not).
 * A day with nothing attached is written exactly as before, byte for byte.
 */
export function threadedSections(cards: readonly Card[], section: (card: Card) => readonly string[]): string[] {
  return threadCards(cards).flatMap(({ card, depth }) => quoted(section(card), depth))
}

function quoted(lines: readonly string[], depth: number): string[] {
  if (depth === 0) return [...lines]
  const mark = '> '.repeat(depth)
  return lines.map((line) => (line === '' ? mark.trimEnd() : `${mark}${line}`))
}
