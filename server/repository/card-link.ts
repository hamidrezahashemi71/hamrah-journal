import type { BlankFillColumn } from '../../shared/day-sync/proposal.ts'
import { CardSchema, type Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { assertLinkAllowed, assertTicketFree, CardLinkRefused } from './card-refusals.ts'
import { appendRevision, type WrittenBy } from './card-revisions.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'

/**
 * **A card he typed, linked to the broker fact it was about — its blank columns filled, nothing else touched**
 * (day 23B-1, R-a, D-311, D-323).
 *
 * The only write in the app that changes a ticket, a plan link or a broker figure on an existing row, and it
 * can only go one way: **empty → value, once**. `linkTradeToPlan` below is the same write for the plan link alone. Each column is its own `UPDATE … WHERE <col> IS NULL`, so a
 * value he typed is never replaced even if a caller asked for it, and a column filled since is left alone.
 * `NEVER_UPDATED` and the update input are untouched: the form's PATCH still cannot reach any of these (D-255).
 *
 * The rules a CHECK cannot see run first, on the row as it would be: the plan link's kind and account (D-091)
 * and the ticket's uniqueness (D-235) — the same functions a create passes. And the ticket is the identity of
 * the link: if it was not written, the link did not happen, and the whole sync is refused rather than leaving
 * the costs of one deal on a card that names none.
 */
export interface BlankFill {
  readonly card_id: string
  readonly values: Partial<Record<BlankFillColumn, string | number>>
}

/** The columns, the setup and the revision in one transaction of its own — a savepoint inside a caller's (FIELD-1E). */
export function fillBlanks(db: Db, fill: BlankFill, updatedAt: string, written: WrittenBy): Card {
  return db.transaction(() => fillBlanksNow(db, fill, updatedAt, written))()
}

function fillBlanksNow(db: Db, fill: BlankFill, updatedAt: string, written: WrittenBy): Card {
  const current = getCard(db, fill.card_id)
  if (current === null) throw new CardLinkRefused(`the card ${fill.card_id} this row was to be linked to is no longer in the journal`)

  const blanks = (Object.entries(fill.values) as [BlankFillColumn, string | number][]).filter(([column]) => current[column] === null)
  const ticket = fill.values.mt5_ticket
  if (ticket !== undefined && current.mt5_ticket !== null) {
    throw new CardLinkRefused(`the card ${fill.card_id} already holds ${current.mt5_ticket}, so it cannot also be ${String(ticket)}`)
  }
  /** A plan link asked for where he chose another is refused, never dropped: a 201 that did not link is the defect. */
  const plan = fill.values.from_plan_card_id
  if (plan !== undefined && current.from_plan_card_id !== null && current.from_plan_card_id !== plan) {
    throw new CardLinkRefused(`the card ${fill.card_id} is already recorded from ${current.from_plan_card_id}, so it cannot also be from ${String(plan)}`)
  }
  if (blanks.length === 0) return current

  const next = CardSchema.parse({ ...current, ...Object.fromEntries(blanks), updated_at: updatedAt })
  if (current.from_plan_card_id === null) assertLinkAllowed(db, next, 'live')
  assertTicketFree(db, next)

  for (const [column, value] of blanks) {
    // `column` is one of BLANK_FILL_COLUMNS — a constant, never input.
    const info = db
      .prepare(`UPDATE cards SET ${column} = ?, updated_at = ? WHERE id = ? AND ${column} IS NULL AND ${visible('live')}`)
      .run(value, updatedAt, fill.card_id)
    if (info.changes !== 1 && column === 'mt5_ticket') {
      throw new CardLinkRefused(`the card ${fill.card_id} could not take ${String(value)}`)
    }
  }
  const filled = getCard(db, fill.card_id) ?? next
  // One revision for the fill, and the plan's setup joins it (FIELD-1E, D-602): the link and its carry-over are one write.
  const revision = appendRevision(db, { card: filled, written, at: updatedAt, before: current })
  // Only the write that sets the link carries the plan's setup with it: a card linked before keeps what it had.
  if (blanks.some(([column]) => column === 'from_plan_card_id')) {
    inheritPlanSetup(db, fill.card_id, updatedAt, { by: written.by, join: revision })
    inheritPlanGrade(db, fill.card_id, updatedAt, { by: written.by, join: revision }) // PLAN-3 (D-837)
  }
  return getCard(db, fill.card_id) ?? filled
}

/**
 * **A trade just linked to a plan takes the plan's setup — when it names none** (owner's ruling, 2026-10-13, D-536,
 * reversing D-522's "not done"). His main flow is plan → pending order → automatic `#trade`, and that trade arrived
 * untagged, so the plan's own setup was lost between the two cards.
 *
 * The one write of an owner's column that is not the form's PATCH, and it is narrow on purpose:
 * - **empty → value, once**: `setup_id IS NULL` is in the statement, so a setup he set — "no setup" (`NONE`) included,
 *   which is a decision and not a blank — is never replaced, whatever the caller asked;
 * - only `setup_id`: his checklist, plan answer and mistakes are about the trade he took, and no plan knows them;
 * - a plan that names no setup gives none, and the trade stays untagged — R17 still asks him;
 * - **a pyramid's later leg takes none** (owner's ruling, 2026-10-13, D-540): a leg follows leg 1's setup, also when
 *   the leg itself is linked to a plan. Its own column stays empty, which is what `effectiveSetup` reads leg 1 through;
 * - called by the two writes that set the link (`fillBlanks` above, and a card the sync creates already linked), in
 *   their transaction. `setup_id` is NOT in `BLANK_FILL_COLUMNS`: it is in no preview, no fill list and no fingerprint.
 *
 * Returns whether the trade took one.
 */
export function inheritPlanSetup(db: Db, tradeId: string, updatedAt: string, written: WrittenBy): boolean {
  return db.transaction(() => inheritPlanSetupNow(db, tradeId, updatedAt, written))()
}

function inheritPlanSetupNow(db: Db, tradeId: string, updatedAt: string, written: WrittenBy): boolean {
  const before = getCard(db, tradeId)
  const info = db
    .prepare(
      `UPDATE cards AS trade SET setup_id = plan.setup_id, updated_at = ?
         FROM cards AS plan
        WHERE trade.id = ? AND trade.setup_id IS NULL AND plan.id = trade.from_plan_card_id
          AND plan.account_id = trade.account_id AND plan.setup_id IS NOT NULL
          AND (trade.leg_index IS NULL OR trade.leg_index = 1)
          AND ${visible('live', 'trade')} AND ${visible('live', 'plan')}`,
    )
    .run(updatedAt, tradeId)
  const after = info.changes === 1 ? getCard(db, tradeId) : null
  // Joins the revision of the write that set the link, when the caller names it (`fillBlanks`, a sync's creation).
  if (before !== null && after !== null) appendRevision(db, { card: after, written, at: updatedAt, before })
  return info.changes === 1
}

/**
 * **A trade just linked to a plan takes the plan's grade — into a blank, once** (PLAN-3, D-837): so STATS-1's "are my
 * A's better than my C's?" reads the grade the plan had when it was acted on, never one changed after the outcome was
 * known. Every leg takes its own plan's (a grade is the plan's, not the pyramid's); a plan with no grade gives none.
 * Called by the writes that set the link — `fillBlanks`, a card the sync creates linked, and «ثبت معامله»'s create —
 * in their transaction, joining their revision. Returns whether the trade took one.
 */
export function inheritPlanGrade(db: Db, tradeId: string, updatedAt: string, written: WrittenBy): boolean {
  return db.transaction(() => {
    const before = getCard(db, tradeId)
    const info = db
      .prepare(
        `UPDATE cards AS trade SET grade = plan.grade, updated_at = ?
           FROM cards AS plan
          WHERE trade.id = ? AND trade.grade IS NULL AND plan.id = trade.from_plan_card_id
            AND plan.account_id = trade.account_id AND plan.grade IS NOT NULL
            AND ${visible('live', 'trade')} AND ${visible('live', 'plan')}`,
      )
      .run(updatedAt, tradeId)
    const after = info.changes === 1 ? getCard(db, tradeId) : null
    if (before !== null && after !== null) appendRevision(db, { card: after, written, at: updatedAt, before })
    return info.changes === 1
  })()
}

/**
 * **A trade's plan, set once from empty — after the card was written** (5L-B-fix; owner's ruling, 2026-10-11, closing
 * D-428's M3). An automatic `#trade` is written at the entry with no link, and a `#plan` he types afterwards — or one
 * that was there and held no ticket — is his to name: by the proposal on the card or in the trade's form, both through
 * here. It is `fillBlanks` with the one column, so the same rules hold: the plan is a live plan of the same account
 * (D-091), and a card that already names a plan keeps it — another plan is refused, the same plan changes nothing.
 * The form's PATCH still cannot carry the link (D-255).
 *
 * A card that is deleted, or not there, takes nothing — and that is said: a 201 that did not link is the defect.
 */
export function linkTradeToPlan(db: Db, cardId: string, planId: string, updatedAt: string, written: WrittenBy): Card {
  const link = db.transaction((): Card => {
    const card = fillBlanks(db, { card_id: cardId, values: { from_plan_card_id: planId } }, updatedAt, written)
    if (card.from_plan_card_id !== planId) throw new CardLinkRefused(`the card ${cardId} is not in the journal, so it was not linked`)
    return card
  })
  return link()
}
