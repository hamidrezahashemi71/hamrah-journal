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
 * - **A click that ends a text selection.** He was reading, not opening. Checked through the selection
 *   itself: pressing the mouse down collapses an old selection, so a plain click still opens the card,
 *   and only a drag that selected something arrives here non-collapsed. Seen in Chromium on 11d: a click
 *   back **on** the still-selected words does not collapse the selection before `click` fires, so that
 *   click opens nothing either — he is still reading — and the next one opens the card.
 *
 * **Cannot see, said plainly:** a double-click to select a word opens the card on its first click. The
 * only fix is delaying every single click by a double-click interval, which costs more than it saves.
 */

export const OWN_CLICK_SELECTOR =
  'a, button, input, select, textarea, label, summary, dialog, [contenteditable], [data-own-click]'

export function clickOpensCard(target: EventTarget | null, selection: Pick<Selection, 'isCollapsed'> | null): boolean {
  if (!(target instanceof Element)) return false
  if (target.closest(OWN_CLICK_SELECTOR) !== null) return false
  return selection?.isCollapsed ?? true
}
