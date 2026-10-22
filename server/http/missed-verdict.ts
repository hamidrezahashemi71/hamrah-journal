import { Hono } from 'hono'

import type { HypoOutcome } from '../../shared/schemas/missed-facts.ts'
import type { Db } from '../db/connection.ts'
import { getCard } from '../repository/cards.ts'
import { setHypoOutcome, stillMissed } from '../repository/plan-missed.ts'
import type { BarsSource } from '../terminal/bars-source.ts'
import { readHypo, type HypoSkip } from '../terminal/hypo-read.ts'

/**
 * **What a missed plan would have done, read and kept once** (GREEN-3 B, D-684). On the terminal's sub-app for D-241's
 * reason: it reads MetaTrader's bars, and no route `createApp` builds can. The card asks for it right after «از دست رفت»
 * and again whenever it shows a missed plan still unread (scope-warden: no pass, no timer, no loop).
 *
 * A verdict is written once (`setHypoOutcome`) and then only read back; an unread plan answers why, and writes
 * nothing — no bars is never NEITHER.
 */
export const MISSED_VERDICT_PATH = '/missed-verdict'

export type MissedVerdict =
  | { readonly state: 'read'; readonly outcome: HypoOutcome; readonly at: string }
  | { readonly state: 'unread'; readonly reason: HypoSkip }

export function missedVerdictRoutes(bars: BarsSource, db: Db, now: () => Date) {
  return new Hono().post('/:id', async (c) => {
    const plan = getCard(db, c.req.param('id'))
    if (plan === null || plan.deleted_at !== null) return c.json({ error: 'not found' } as const, 404)
    if (plan.missed_at === null) return c.json({ error: 'this plan is not marked missed' } as const, 409)
    // Marked, then filled, closed or decided by its alternative: what it became is not a missed setup — nothing is read.
    if (!stillMissed(db, plan)) return c.json({ error: 'this plan was taken or closed since it was marked missed' } as const, 409)
    if (plan.hypo_outcome !== null && plan.hypo_at !== null) return c.json<MissedVerdict>({ state: 'read', outcome: plan.hypo_outcome, at: plan.hypo_at })

    const reading = await readHypo(db, bars, plan, now(), c.req.raw.signal)
    if (!reading.ok) return c.json<MissedVerdict>({ state: 'unread', reason: reading.reason })
    setHypoOutcome(db, plan.id, reading.outcome, reading.at)
    const kept = getCard(db, plan.id)
    // A reading that raced an undo wrote nothing: say what the journal holds, never what was read.
    if (kept?.hypo_outcome == null || kept.hypo_at === null) return c.json({ error: 'this plan is not marked missed' } as const, 409)
    return c.json<MissedVerdict>({ state: 'read', outcome: kept.hypo_outcome, at: kept.hypo_at })
  })
}
