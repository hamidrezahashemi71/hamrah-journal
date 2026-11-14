import type { Card } from '../../shared/schemas/card.ts'
import { tradeOutcome } from '../../shared/trade-outcome.ts'
import { typeRiskRefusal, untypeRiskRefusal, type TypedRiskFacts } from '../../shared/typed-risk.ts'
import type { Db } from '../db/connection.ts'
import { appendRevision, type WrittenBy } from './card-revisions.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'
import { getCardInAnyState } from './deleted-cards.ts'
import { getInstrument } from './instruments.ts'
import { WriteRefused } from './refusals.ts'
import { listSettlingCards } from './settling-cards.ts'

/**
 * All SQL for **a risk typed afterwards** (PLAYS-1C, migration 0071, D-1002) — the one writer of `cards.risk_typed_minor`
 * and `risk_typed_at`: the create, the patch and the repository's UPDATE leave both out (`NEVER_UPDATED`).
 *
 * - **The press** (`typeRisk`): blank → his amount, with the moment — `risk_typed_minor IS NULL` in the UPDATE, so it is
 *   written once whatever was asked; only on a closed trade with no recorded R (`typeRiskRefusal`), judged on the facts
 *   the datasets compute R from: the trade, its live settling cards, the account's definition of its symbol.
 * - **The undo** (`untypeRisk`): both back to NULL — the one change 0071's trigger lets through — only within 15 s shown
 *   + 5 s grace of the moment stored (`untypeRiskRefusal`), by the injected clock (his Q1 of 2026-11-14).
 *
 * Each a card edit, as a play's press is: one transaction, `updated_at` moved, a revision of its own — the press is one
 * line of the history and the undo another (his Q2); nothing is erased. Instants arrive as arguments; no clock here.
 */
export class TypedRiskRefused extends WriteRefused {
  override name = 'TypedRiskRefused'
}

export interface TypeRiskInput {
  readonly accountId: string
  readonly cardId: string
  readonly riskMinor: number
  /** The press's instant, with his offset — stored as the moment, and the revision's. */
  readonly at: string
  readonly written: WrittenBy
}

export interface UntypeRiskInput {
  readonly accountId: string
  readonly cardId: string
  /** The clock the window is judged by. */
  readonly now: Date
  readonly at: string
  readonly written: WrittenBy
}

/**
 * The trade and what its R is measured from — as the datasets measure it. Read in any state, so a trade in the bin is
 * told so in words (the UPDATE's `visible('live')` is the backstop); a card of another account is not found.
 */
function factsOf(db: Db, accountId: string, cardId: string): { readonly card: Card; readonly facts: TypedRiskFacts } {
  const card = getCardInAnyState(db, cardId)
  if (card?.account_id !== accountId) throw new TypedRiskRefused(`the trade ${cardId} is not in this account`)
  const instrument = card.symbol === null ? null : getInstrument(db, accountId, card.symbol)
  const outcome = tradeOutcome(card, listSettlingCards(db, accountId, [card.id]), instrument ?? undefined)
  return {
    card,
    facts: {
      kind: card.kind, deleted_at: card.deleted_at, risk_typed_minor: card.risk_typed_minor, risk_typed_at: card.risk_typed_at,
      closed: outcome.state === 'closed', recorded_r_hundredths: outcome.state === 'closed' ? outcome.r_hundredths : null,
    },
  }
}

function written(db: Db, before: Card, input: { readonly at: string; readonly written: WrittenBy }): Card {
  const after = getCard(db, before.id)
  // Unreachable after a written UPDATE — said, so "every change keeps its history row" holds without a condition.
  if (after === null) throw new Error(`card ${before.id} was written and then could not be read`)
  appendRevision(db, { card: after, written: input.written, at: input.at, before })
  return after
}

/** The moment each live trade of the account had its risk typed — «تکمیل داده‌ها»'s «… · 14:02» (the export carries none). */
export function typedMomentsOf(db: Db, accountId: string): ReadonlyMap<string, string> {
  const rows = db.prepare(`SELECT id, risk_typed_at FROM cards WHERE account_id = ? AND risk_typed_at IS NOT NULL AND ${visible('live')}`).all(accountId) as { id: string; risk_typed_at: string }[]
  return new Map(rows.map((row) => [row.id, row.risk_typed_at]))
}

export function typeRisk(db: Db, input: TypeRiskInput): Card {
  return db.transaction((): Card => {
    const { card, facts } = factsOf(db, input.accountId, input.cardId)
    const refusal = typeRiskRefusal(facts, input.riskMinor)
    if (refusal !== null) throw new TypedRiskRefused(refusal)
    const changed = db.prepare(
      `UPDATE cards SET risk_typed_minor = @risk, risk_typed_at = @at, updated_at = @at
        WHERE id = @id AND account_id = @accountId AND risk_typed_minor IS NULL AND ${visible('live')}`,
    ).run({ risk: input.riskMinor, at: input.at, id: card.id, accountId: input.accountId }).changes
    if (changed !== 1) throw new TypedRiskRefused('this trade’s risk was typed already — it is final')
    return written(db, card, input)
  })()
}

export function untypeRisk(db: Db, input: UntypeRiskInput): Card {
  return db.transaction((): Card => {
    const { card, facts } = factsOf(db, input.accountId, input.cardId)
    const refusal = untypeRiskRefusal(facts, input.now.getTime())
    if (refusal !== null) throw new TypedRiskRefused(refusal)
    const changed = db.prepare(
      `UPDATE cards SET risk_typed_minor = NULL, risk_typed_at = NULL, updated_at = @at
        WHERE id = @id AND account_id = @accountId AND risk_typed_minor IS NOT NULL AND ${visible('live')}`,
    ).run({ at: input.at, id: card.id, accountId: input.accountId }).changes
    if (changed !== 1) throw new TypedRiskRefused('no risk was typed on this trade')
    return written(db, card, input)
  })()
}
