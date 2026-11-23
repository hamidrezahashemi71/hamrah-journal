/**
 * **Where a «…» menu is drawn** (TAG-2, D-1085): inside the modal `<dialog>` its trigger sits in, when there is one —
 * a modal's page is inert and under the top layer, so a menu drawn on the page's `body` from inside the lesson form
 * would be neither seen nor pressed — else null, which Radix's `Portal` reads as the page's `body`, as every card's
 * menu has always been drawn (a card is never inside a dialog). Pure, so the card's path is pinned by a test.
 */
export function portalTargetOf(trigger: Pick<Element, 'closest'> | null): Element | null {
  return trigger?.closest('dialog') ?? null
}
