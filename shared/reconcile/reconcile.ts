import { brokerStampIso, measurementOf } from '../broker-clock.ts'
import { balanceEffectMinor } from '../card-kinds/balance.ts'
import { kindFilledFrom } from '../card-kinds/index.ts'
import { cardsOfKind } from '../card-kinds/link.ts'
import type { CardKindId } from '../card-kinds/types.ts'
import { clockBasis, placeBy, type Measurement } from '../clock-history.ts'
import type { DaySyncProposal, SyncRow } from '../day-sync/proposal.ts'
import { tradeStampsOf } from '../refused-deals.ts'
import type { Card } from '../schemas/card.ts'
import type { Deal, DealsSnapshot } from '../schemas/deal.ts'
import type { Ticket } from '../schemas/primitives.ts'
import type { Binding } from '../terminal-fill.ts'
import { openingDeposits } from './opening-deposits.ts'

/**
 * **Does the journal's balance equal MetaTrader's — and if not, why** (day 23B-2, HAMRAH_DAY_SYNC_SPEC §5 and the
 * queue's 23B-2 additions). Pure: the route reads the terminal and the store and hands the facts in (rule 8).
 *
 * The badge compares two figures, both integer minor units: the journal's balance, derived from the registry's
 * balance terms (D-332), and `account_info()`'s BALANCE — not equity — read at the same request. **Equal to the cent
 * is ✅; anything else is ⚠ with the exact difference; a balance that could not be read is "cannot reconcile", never
 * a ✅.**
 *
 * On a difference it names what it can prove, each with the row and why, and the money each accounts for — read off
 * the same proposal "sync what's missing" would show, so the cause and its cure are one list. Kinds come from the
 * registry; this file names none (rule 7). What the causes do not add up to is reported as `unexplained_minor`, never
 * spread over them.
 */

export type Unavailable =
  /** No connector answered, or it answered that no terminal is running (D-241). */
  | { readonly reason: 'connector' | 'terminal' }
  /** Something answered, not in the shape a balance comes in — a defect, kept apart from absence. */
  | { readonly reason: 'unreadable'; readonly detail: string }
  /** The journal account names no MetaTrader login, or the terminal is on another one (D-244): not his balance. */
  | { readonly reason: 'binding'; readonly binding: Exclude<Binding, 'matching'>; readonly terminal_login: number }

/** Why a row the sync would write is not written by default — the ones the journal may not decide by itself. */
export type HeldBack = 'twin' | 'deleted' | 'opening-unrecorded' | 'trade-row-skipped' | 'opening-sum'

export type ReconcileCause =
  /** A deal the journal has no card for yet; `held_back` null means "sync what's missing" writes it as offered. */
  | { readonly cause: 'unsynced'; readonly ticket: Ticket; readonly day: string; readonly kind: CardKindId; readonly effect_minor: number; readonly held_back: HeldBack | null }
  /** A deal the journal refuses to record by name — an unknown symbol, a fee, a reversal. */
  | { readonly cause: 'refused'; readonly ticket: Ticket; readonly symbol: string; readonly reason: string; readonly effect_minor: number }
  /**
   * A deposit or a withdrawal the journal does not hold, the initial balance does not cover, and the proposal does not
   * offer as a `#balance` row (23B-4: only when the proposal itself was refused) — else it is `unsynced`, once.
   */
  | { readonly cause: 'balance-operation'; readonly ticket: Ticket; readonly broker_time: string; readonly effect_minor: number }
  /** A card holding a closing deal's ticket whose money is not the deal's — a value he typed or edited, kept. */
  | { readonly cause: 'result-differs'; readonly ticket: Ticket; readonly card_id: string; readonly recorded_minor: number; readonly deal_minor: number; readonly effect_minor: number }

/** Why the causes could not be listed at all — the difference still stands. */
export type CausesUnknown =
  | { readonly reason: 'history'; readonly detail: string }
  | { readonly reason: 'clock'; readonly detail: string }

export type Reconciliation =
  | { readonly state: 'unavailable'; readonly unavailable: Unavailable }
  | { readonly state: 'reconciled'; readonly journal_minor: number; readonly mt5_minor: number }
  | {
      readonly state: 'differs'
      readonly journal_minor: number
      readonly mt5_minor: number
      /** MetaTrader's balance less the journal's: positive when the journal is short. */
      readonly difference_minor: number
      readonly causes: readonly ReconcileCause[]
      readonly causes_unknown: CausesUnknown | null
      /** The difference less what the causes account for. Zero when they explain it to the cent. */
      readonly unexplained_minor: number
    }

/** What the route read for the causes: the history since the account opened, and the proposal made from it. */
export type History =
  | { readonly state: 'unread'; readonly detail: string }
  | {
      readonly state: 'read'
      readonly snapshot: DealsSnapshot
      readonly proposal: DaySyncProposal
      /** Every live card holding a ticket. */
      readonly ticketed: readonly Card[]
      /** The live cards of the days in scope — where a held-back row's typed twin is found. */
      readonly scopeCards: readonly Card[]
      readonly openedOn: string
      readonly initialBalanceMinor: number
      /** The broker's clock as kept (23B-4): a balance row is placed on its day by the offset valid on its date. */
      readonly clockHistory: readonly Measurement[]
    }

/** The two figures agree: there is nothing to explain, so no history is asked for. */
export function compareBalances(journal_minor: number, mt5_minor: number): Reconciliation | null {
  return journal_minor === mt5_minor ? { state: 'reconciled', journal_minor, mt5_minor } : null
}

export function reconcile(journal_minor: number, mt5_minor: number, history: History): Reconciliation {
  const agreed = compareBalances(journal_minor, mt5_minor)
  if (agreed !== null) return agreed
  const difference_minor = mt5_minor - journal_minor
  const { causes, causes_unknown } = causesOf(history)
  const explained = causes.reduce((total, cause) => total + cause.effect_minor, 0)
  return { state: 'differs', journal_minor, mt5_minor, difference_minor, causes, causes_unknown, unexplained_minor: difference_minor - explained }
}

function causesOf(read: History): { causes: ReconcileCause[]; causes_unknown: CausesUnknown | null } {
  if (read.state === 'unread') return { causes: [], causes_unknown: { reason: 'history', detail: read.detail } }
  const { snapshot, proposal } = read
  // A balance row a card already holds, or the proposal offers (or calls synced), is not a second cause (23B-4).
  const accountedFor = new Set([
    ...read.ticketed.flatMap((card) => card.mt5_ticket ?? []),
    ...(proposal.ok ? [...proposal.rows, ...proposal.synced].map((row) => row.ticket) : []),
  ])
  // The sync's own rule: a weekend read places by the latest stored measurement (D-380).
  const basis = clockBasis(read.clockHistory, measurementOf(snapshot.clock))
  const dayOf = basis === null ? null : (stamp: number): string => placeBy(basis, stamp).day
  const deposits = openingDeposits({
    balanceDeals: snapshot.balance_deals, deals: tradeStampsOf(snapshot), openedOn: read.openedOn,
    initialBalanceMinor: read.initialBalanceMinor, dayOf, readsTheOpening: true,
  }).uncovered.filter((row) => !accountedFor.has(row.ticket)).map((row): ReconcileCause => ({
    cause: 'balance-operation', ticket: row.ticket, broker_time: brokerStampIso(row.broker_time_unix), effect_minor: row.amount_minor,
  }))
  const differs = resultsThatDiffer(snapshot.deals, read.ticketed)

  if (!proposal.ok) {
    const detail = proposal.refusal.reason === 'clock' ? proposal.refusal.detail : proposal.refusal.binding
    return { causes: [...deposits, ...differs], causes_unknown: { reason: 'clock', detail } }
  }
  const unsynced = proposal.rows.flatMap((row): ReconcileCause[] => {
    const effect = rowEffect(row)
    if (effect === null) return []
    const effect_minor = lessTypedTwin(row, effect, read.scopeCards)
    return [{ cause: 'unsynced', ticket: row.ticket, day: row.day, kind: row.kind, effect_minor, held_back: heldBack(row, proposal.rows) }]
  })
  const refused = proposal.refused.flatMap((row): ReconcileCause[] => {
    const deal = snapshot.deals.find((one) => one.ticket === row.ticket)
    return deal === undefined ? [] : [{ cause: 'refused', ticket: row.ticket, symbol: row.symbol, reason: row.refusal.reason, effect_minor: dealNet(deal) }]
  })
  return { causes: [...unsynced, ...refused, ...deposits, ...differs], causes_unknown: null }
}

/** What the card a row would write does to the balance — through the registry, as for any card (D-332). */
function rowEffect(row: SyncRow): number | null {
  const { profit_minor = null, loss_minor = null, commission_minor = null, swap_minor = null, amount_minor = null } = row.columns
  return balanceEffectMinor({ id: row.ticket, kind: row.kind, profit_minor, loss_minor, commission_minor, swap_minor, amount_minor })
}

/**
 * **The part of a held-back row's money his typed twin does not already hold** (`data-integrity-reviewer`, 23B-2). A
 * row held back beside a card he typed is not wholly missing money: his card is counted in the balance, so only what the
 * deal differs from it by is a cause. A row with no twin, or a twin that moves nothing, keeps its whole effect.
 */
function lessTypedTwin(row: SyncRow, effect: number, cards: readonly Card[]): number {
  const twin = row.twin === null ? undefined : cards.find((card) => card.id === row.twin?.card_id)
  const typed = twin === undefined ? null : balanceEffectMinor(twin)
  return typed === null ? effect : effect - typed
}

/** Why the preview starts this row on skip — each a choice only he may make. Null: it is offered ticked. */
function heldBack(row: SyncRow, rows: readonly SyncRow[]): HeldBack | null {
  if (row.choice !== 'skip') return null // written, or linked to the plan it exactly is (PLAN-1)
  if (row.twin !== null) return 'twin'
  if (row.deleted !== null) return 'deleted'
  if (row.opening_sum !== null) return 'opening-sum'
  if (row.settles !== null && 'opening' in row.settles && row.settles.opening === 'unrecorded') return 'opening-unrecorded'
  const settles = row.settles
  return settles !== null && 'row_ticket' in settles && rows.some((one) => one.ticket === settles.row_ticket) ? 'trade-row-skipped' : null
}

/** Everything a deal moved the balance by, as MetaTrader's History row adds it up. */
const dealNet = (deal: Deal): number => deal.profit_minor + deal.commission_minor + deal.swap_minor + deal.fee_minor

/**
 * **A card holding a closing deal's ticket whose money is not that deal's net** — he typed or edited it, and the
 * journal keeps his value (R-a: a sync never overwrites one). The kind is the registry's closing-deal kind.
 */
function resultsThatDiffer(deals: readonly Deal[], ticketed: readonly Card[]): ReconcileCause[] {
  const closingKind = kindFilledFrom('DEAL', 'closing')
  if (closingKind === null) return []
  return cardsOfKind(ticketed, closingKind.id).flatMap((card): ReconcileCause[] => {
    const deal = deals.find((one) => one.ticket === card.mt5_ticket)
    const recorded = deal === undefined ? null : balanceEffectMinor(card)
    if (deal === undefined || recorded === null || recorded === dealNet(deal)) return []
    return [{
      cause: 'result-differs', ticket: deal.ticket, card_id: card.id, recorded_minor: recorded, deal_minor: dealNet(deal),
      effect_minor: dealNet(deal) - recorded,
    }]
  })
}
