/**
 * **The ids from a card up through the cards it is drawn under** — itself first (LIVE-1 AMENDMENT A). What
 * `attachRefusal` needs to refuse a drop that would put a card under its own descendant; the client walks the day it
 * holds, the server the table (`attachmentChain`). Bounded and loop-safe: a damaged row cannot hang the page.
 */
export function chainOf(cards: readonly { readonly id: string; readonly attached_to_card_id: string | null }[], id: string): string[] {
  const parentOf = new Map(cards.map((card) => [card.id, card.attached_to_card_id]))
  const chain: string[] = []
  for (let at: string | null = id; at !== null && !chain.includes(at) && chain.length < 64; at = parentOf.get(at) ?? null) chain.push(at)
  return chain
}
