import { z } from 'zod'

import type { TicketNamespace } from '../schemas/terminal.ts'
import { analysisKind } from './analysis.ts'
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
} as const satisfies Record<CardKindId, CardKindDefinition>

/** The definitions in display order — what a list or a toolbar iterates. */
export const CARD_KIND_LIST: readonly CardKindDefinition[] = CARD_KIND_IDS.map((id) => CARD_KINDS[id])

/** Derived from the registry, so the enum, the registry and the DB CHECK cannot disagree. */
export const CardKindIdSchema = z.enum(CARD_KIND_IDS)

export function getCardKind(id: CardKindId): CardKindDefinition {
  return CARD_KINDS[id]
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
 * **The kind a MetaTrader row of this namespace fills** — a pending order or an open position opens a
 * `#plan` — or null when nothing takes it, which is `DEAL` until the `#trade` session.
 *
 * `filledFromTerminal` read backwards, exactly as `kindRecordedFrom` reads `linkedFrom`: it is what
 * lets the fill open the right form, and name it, without spelling a kind outside this folder (rule 7).
 */
export function kindFilledFrom(namespace: TicketNamespace): CardKindDefinition | null {
  return CARD_KIND_LIST.find((definition) => definition.filledFromTerminal.includes(namespace)) ?? null
}

export function isCardKindId(value: unknown): value is CardKindId {
  return CardKindIdSchema.safeParse(value).success
}

export { CARD_KIND_IDS }
export type { CardKindDefinition, CardKindId }
