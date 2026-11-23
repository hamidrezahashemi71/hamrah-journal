import type { Card } from '../../shared/schemas/card.ts'
import { SignalPlanSchema, type SignalPlan, type SignalPlanLink } from '../../shared/schemas/signal-plan.ts'
import type { Db } from '../db/connection.ts'
import { LINK_SOURCE_KIND_IDS } from './open-plans.ts'
import { WriteRefused } from './refusals.ts'

/**
 * **A #plan made from a shadow signal** (UX-11 item 29, migration 0080, D-1052).
 *
 * - **Insert-only, once per signal and once per plan** — nothing here updates or deletes a row (`shadow-only.test.ts`);
 *   the signal's, the plan's or the account's delete takes it by cascade.
 * - The one writer: the plan's create, inside its own transaction. It reads both rows — the signal of the plan's own
 *   account, the plan a kind a trade is recorded from — since a trigger naming `cards` would break its rebuilds (0080).
 * - The signal stays what it is: SHADOW, never sent, never rewritten (D-388).
 */
export class SignalPlanRefused extends WriteRefused {
  override name = 'SignalPlanRefused'
}

const COLUMNS = 'signal_id, card_id, account_id, made_at'
const rowOf = (row: unknown): SignalPlan => SignalPlanSchema.parse(row)

/** The plan just created, linked to the signal it was made from — or refused, and the create with it. */
export function linkSignalPlan(db: Db, link: { readonly signalId: string; readonly card: Card; readonly madeAt: string }): SignalPlan {
  const { signalId, card, madeAt } = link
  if (!LINK_SOURCE_KIND_IDS.includes(card.kind)) throw new SignalPlanRefused('a shadow signal makes a plan, and only a plan')
  const signal = db.prepare('SELECT account_id FROM signals WHERE id = ?').get(signalId) as { account_id: string } | undefined
  if (signal === undefined || signal.account_id !== card.account_id) throw new SignalPlanRefused('this account holds no such shadow signal')
  const row = SignalPlanSchema.parse({ signal_id: signalId, card_id: card.id, account_id: card.account_id, made_at: madeAt })
  const added = db.prepare(`INSERT INTO signal_plans (${COLUMNS}) VALUES (@signal_id, @card_id, @account_id, @made_at) ON CONFLICT DO NOTHING`).run(row)
  if (added.changes === 0) throw new SignalPlanRefused('a plan was already made from this signal')
  return row
}

/** The plans made from these signals of one account, by signal — what the day's list says beside each row. */
export function plansOfSignals(db: Db, accountId: string, signalIds: readonly string[]): SignalPlanLink[] {
  if (signalIds.length === 0) return []
  const rows = db.prepare(`SELECT signal_id, card_id FROM signal_plans WHERE account_id = ? AND signal_id IN (${signalIds.map(() => '?').join(', ')}) ORDER BY rowid`)
    .all(accountId, ...signalIds) as SignalPlanLink[]
  return rows.map((row) => ({ signal_id: row.signal_id, card_id: row.card_id }))
}

/** Every #plan of the account made from a shadow signal, any day — a trade recorded from one belongs to its signal (D-1074). */
export function signalPlanCardIds(db: Db, accountId: string): ReadonlySet<string> {
  const rows = db.prepare('SELECT card_id FROM signal_plans WHERE account_id = ?').all(accountId) as { card_id: string }[]
  return new Set(rows.map((row) => row.card_id))
}

/** Every row as a backup holds it, in the order written. */
export function listAllSignalPlans(db: Db): SignalPlan[] {
  return db.prepare(`SELECT ${COLUMNS} FROM signal_plans ORDER BY rowid`).all().map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackSignalPlan(db: Db, plan: SignalPlan): void {
  db.prepare(`INSERT INTO signal_plans (${COLUMNS}) VALUES (@signal_id, @card_id, @account_id, @made_at)`).run(SignalPlanSchema.parse(plan))
}
