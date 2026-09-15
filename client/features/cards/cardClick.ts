/**
 * **Whether a click on a card's surface opens the card.** `PHASE2_CARD_INTERACTION_SPEC.md` §3.
 *
 * The card is not a `<button>`: it holds buttons and screenshots, and a button may not contain
 * interactive elements — screen readers would flatten the whole card into one label. The keyboard path
 * is the card's own Edit button, which is already in the tab order; the surface is a mouse convenience
 * that calls the same handler, adds nothing to the tab order and is invisible to assistive tech.
 *
 * ## What the surface must ignore — one check, not a list of special cases
 *
 * - **Anything with a job of its own**: a button, a link, a form control, a dialog. A screenshot is a
 *   button that opens the viewer, so a click on it opens the viewer and not the card. `dialog` is here
 *   because the viewer is rendered inside the card, and React bubbles its clicks up the component tree
 *   — a click on its backdrop would otherwise open the card behind it. `[data-own-click]` is the marker
 *   for anything interactive that is none of those, so the next kind of child is covered by adding one
 *   attribute rather than by remembering this file.
 * - **The card's prose body** (`[data-prose]`, on each kind's body paragraph). Inside the words a click
 *   selects text and opens nothing; the header, metadata row, padding and empty space still open the card.
 *   This is what makes a double-click on a word safe: its first click lands in the prose, so there is no
 *   single click to delay (`DECISIONS_after_11d.md` §1, D-136). A timer was rejected because it would
 *   slow every open to save one edge case.
 * - **A click that ends a text selection.** He was reading, not opening. Checked through the selection
 *   itself: pressing the mouse down collapses an old selection, so a plain click still opens the card,
 *   and only a drag that selected something arrives here non-collapsed. Seen in Chromium on 11d: a click
 *   back **on** the still-selected words does not collapse the selection before `click` fires, so that
 *   click opens nothing either — he is still reading — and the next one opens the card. Since D-136 this
 *   check still earns its place: a drag that starts in the prose and ends on the header lands its click
 *   on the card itself, not inside the prose.
 */

export const OWN_CLICK_SELECTOR =
  'a, button, input, select, textarea, label, summary, dialog, [contenteditable], [data-own-click], [data-prose]'

export function clickOpensCard(target: EventTarget | null, selection: Pick<Selection, 'isCollapsed'> | null): boolean {
  if (!(target instanceof Element)) return false
  if (target.closest(OWN_CLICK_SELECTOR) !== null) return false
  return selection?.isCollapsed ?? true
}
