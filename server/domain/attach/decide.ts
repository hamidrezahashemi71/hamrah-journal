import { attachLinkWrite, attachRefusal, type AttachCard, type AttachFacts, type AttachRefusal, type LinkWrite } from '../../../shared/attach/rules.ts'

/**
 * **May this card be drawn under that one, and what does it write besides?** (LIVE-1 AMENDMENT A; extracted for UX-12 item 7,
 * D-1115, so his drag, a card made under another and a duplicated plan are one decision.) Pure: the two cards, the chain
 * above the parent and the day they stand in are handed in, as the caller read them — nothing here reads or writes.
 *
 * A parent that is not there, or is in the bin, is `DELETED` — the caller reads live cards, so it never holds the row.
 */
export type AttachDecision =
  | { readonly refusal: AttachRefusal }
  /** Allowed — `link` is the column the pair's kinds share, set with it; null when the pair is narrative, or already linked. */
  | { readonly refusal: null; readonly link: LinkWrite | null }

export function decideAttach(child: AttachCard, parent: AttachCard | null, facts: AttachFacts): AttachDecision {
  if (parent === null) return { refusal: 'DELETED' }
  const refusal = attachRefusal(child, parent, facts)
  return refusal !== null ? { refusal } : { refusal: null, link: attachLinkWrite(child, parent, facts.asked) }
}
