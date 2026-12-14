import { z } from 'zod'

import type { TerminalSide, TicketNamespace } from '../schemas/terminal.ts'
import { analysisKind } from './analysis.ts'
import { balanceOperationKind } from './balance-operation.ts'
import { liveKind } from './live.ts'
import { noteKind } from './note.ts'
import { planKind } from './plan.ts'
import { resultKind } from './result.ts'
import { tradeKind } from './trade.ts'
import { CARD_KIND_IDS, type CardKindDefinition, type CardKindId } from './types.ts'

/**
 * The card-kind registry. ARCHITECTURE.md §3.
 *
 * This folder is the only place that knows what the kinds are. Everywhere else reads a
 * definition off the registry and uses its fields; `switch (kind)` outside here is a defect
 * and a lint error, because it is what turns "add a fifth kind" from one folder into eight
 * places, one of which gets missed.
 *
 * `satisfies Record<CardKindId, …>` makes completeness a compile error: a kind added to
 * CARD_KIND_IDS and not registered here will not typecheck.
 */
export const CARD_KINDS = {
  ANALYSIS: analysisKind,
  PLAN: planKind,
  TRADE: tradeKind,
  RESULT: resultKind,
  NOTE: noteKind,
  BALANCE: balanceOperationKind,
  LIVE: liveKind,
} as const satisfies Record<CardKindId, CardKindDefinition>

/** The definitions in display order — what a list or a toolbar iterates. */
export const CARD_KIND_LIST: readonly CardKindDefinition[] = CARD_KIND_IDS.map((id) => CARD_KINDS[id])

/**
 * **The kinds he writes himself** (23B-4), in display order — what the new-card picker shows and the digits are drawn
 * from. A kind only a sync writes (`entry: 'sync-only'`, the `#balance` kind) or the journal makes (`automatic`, the
 * `#live` kind, LIVE-1) is in neither, and since both are registered last, no digit of the five he learned moved.
 */
export const WRITABLE_KIND_LIST: readonly CardKindDefinition[] = CARD_KIND_LIST.filter((definition) => definition.entry === 'form')

/** Derived from the registry, so the enum, the registry and the DB CHECK cannot disagree. */
export const CardKindIdSchema = z.enum(CARD_KIND_IDS)

export function getCardKind(id: CardKindId): CardKindDefinition {
  return CARD_KINDS[id]
}

/** Whether he may move a card of this kind in its day's list (FEED-MOVE-1, D-1179). */
export function movesInDay(id: CardKindId): boolean {
  return CARD_KINDS[id].moves === 'in-day'
}

/**
 * **The kind that is recorded from a card of this kind** — a trade, from a plan — or null when
 * nothing is. `linkedFrom` read backwards, so the "Record the trade" button knows which form to open
 * and what to call itself without anything outside this folder naming either kind (D-103).
 */
export function kindRecordedFrom(sourceId: CardKindId): CardKindDefinition | null {
  return CARD_KIND_LIST.find((definition) => definition.linkedFrom === sourceId) ?? null
}

/**
 * **The kind drawn from a card of this kind** — a plan, from an analysis — or null (0030, PLAN-1). `drawnFrom` read
 * backwards, the way `kindRecordedFrom` reads `linkedFrom`: it is what lets the permanent-delete dialog name the cards
 * that would lose their link without spelling a kind.
 */
export function kindDrawnFrom(sourceId: CardKindId): CardKindDefinition | null {
  return CARD_KIND_LIST.find((definition) => definition.drawnFrom === sourceId) ?? null
}

/**
 * **The kind whose cards settle a card of this kind** — a result settles a trade — or null. `settles` read
 * backwards, the way `kindRecordedFrom` reads `linkedFrom`.
 */
export function kindSettledBy(targetId: CardKindId): CardKindDefinition | null {
  return CARD_KIND_LIST.find((definition) => definition.settles === targetId) ?? null
}

/**
 * **How far down the chain of links a kind sits** (23B-1c): 0 for a kind that points at nothing, otherwise one
 * more than the deepest kind it may point at — through `linkedFrom` (`from_plan_card_id`), `settles`
 * (`settles_card_id`), `drawnFrom` (`analysis_card_id`, 0030) or `liveOf` (`live_of_card_id`, 0057), the registry's
 * four link columns and nothing else. An analysis is 0, a plan drawn from it 1, a trade recorded from that plan 2, a
 * result settling that trade and a #live of it 3. `attached_to_card_id` is not one: it joins any two cards, so a
 * restore writes it in a second pass, after every card is in (`restore-links.ts`).
 *
 * Read by restore, which inserts cards in this order so every link meets a card already there, and by the
 * registry's test that the links form no cycle — which is also what keeps this recursion finite.
 */
export function kindLinkDepth(id: CardKindId): number {
  const targets = linkTargetsOf(id)
  return targets.length === 0 ? 0 : 1 + Math.max(...targets.map(kindLinkDepth))
}

/** The kinds a card of this kind may point at, through any of the four link columns. */
export function linkTargetsOf(id: CardKindId): CardKindId[] {
  const { linkedFrom, settles, drawnFrom, liveOf } = CARD_KINDS[id]
  return [linkedFrom, settles, drawnFrom, liveOf].filter((target) => target !== null)
}

/**
 * **The kind that files his edits of an open card of this kind** — a #live, of a trade — or null. `liveOf` read
 * backwards, the way `kindRecordedFrom` reads `linkedFrom`, and only for a kind whose `annotated` says so (LIVE-1).
 */
export function kindAnnotating(targetId: CardKindId): CardKindDefinition | null {
  if (CARD_KINDS[targetId].annotated !== 'live-while-open') return null
  return CARD_KIND_LIST.find((definition) => definition.liveOf === targetId) ?? null
}

/**
 * **How many of these cards close something, and how many are there to close** — results and trades, read off
 * `settles` (14f, D-221). Counting by kind compares kinds, which belongs here and nowhere else. `null` when no
 * kind declares a pair.
 */
export function settlementCounts(kinds: readonly CardKindId[]): { opened: number; settled: number } | null {
  const closer = CARD_KIND_LIST.find((definition) => definition.settles !== null)
  if (closer === undefined) return null
  return {
    opened: kinds.filter((kind) => kind === closer.settles).length,
    settled: kinds.filter((kind) => kind === closer.id).length,
  }
}

/**
 * **The kind a MetaTrader row of this namespace, on this side of a position, fills** — a pending order or an
 * open position opens a `#plan`, an opening deal a `#trade`, a closing deal a `#result` — or null when
 * nothing takes it.
 *
 * `filledFromTerminal` read backwards, exactly as `kindRecordedFrom` reads `linkedFrom`: it is what
 * lets the fill open the right form, and name it, without spelling a kind outside this folder (rule 7).
 *
 * **`side` is required, with no default** (23B-1c): `kindFilledFrom('DEAL')` would have been a trade
 * yesterday and is ambiguous today, so a caller must say which half of the position it means. A deal's
 * side comes from `sideOfDeal`, never from a comparison of its entry.
 */
export function kindFilledFrom(namespace: TicketNamespace, side: TerminalSide): CardKindDefinition | null {
  return (
    CARD_KIND_LIST.find((definition) =>
      definition.filledFromTerminal.some((source) => source.namespace === namespace && source.side === side),
    ) ?? null
  )
}

export function isCardKindId(value: unknown): value is CardKindId {
  return CardKindIdSchema.safeParse(value).success
}

export { CARD_KIND_IDS }
export type { CardKindDefinition, CardKindId }
