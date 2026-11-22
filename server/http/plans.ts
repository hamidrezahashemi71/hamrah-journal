import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { planProposals } from '../../shared/card-kinds/plan-proposal.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import { ChartLinesInputSchema, drawsNothing, ShowOnChartInputSchema } from '../../shared/plan-lines/input.ts'
import { ALL_LINES, type OpenPlan } from '../../shared/schemas/plan-chart-lines.ts'
import { ScenarioInputSchema } from '../../shared/schemas/scenario.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import * as accounts from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { listTicketedCards } from '../repository/card-batch.ts'
import { linkTradeToPlan } from '../repository/card-link.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { closeOwn, reopenPlan, withdrawPlan } from '../repository/plan-closures.ts'
import { chartLinesOf, setChartLines, setShowOnChart } from '../repository/plan-chart.ts'
import { markMissed, unmarkMissed } from '../repository/plan-missed.ts'
import { markTriggered, unmarkTriggered } from '../repository/plan-trigger.ts'
import { listScenarioMembers, setScenario } from '../repository/scenario-groups.ts'

/**
 * **The plans still working, and the plans he withdrew** (day 23B-5, D-359). The open-plans read moved here from
 * `app.ts` when that file reached its ceiling, beside the two routes that change what it answers.
 *
 * A refusal (`ClosureRefused`, a `WriteRefused`) is the app's 400 with its sentence — a plan holding a ticket, already
 * closed, recorded, or a broker closure he asked to reopen. A withdrawal is reversible, so it is not a destructive
 * action and asks no confirmation (rule 6): "Reopen" is its undo.
 *
 * **And a trade's plan, set once after the card was written** (5L-B-fix): the proposals a card may show, and the one
 * write both the proposal and the trade's form make. Not a PATCH — the form's update still cannot carry a link.
 */
const PlanLinkSchema = z.strictObject({ plan_id: IdSchema })

const notFound = { error: 'not found' } as const

export function planRoutes({ db, now, newId }: { db: Db; now: () => Date; newId: () => string }) {
  return new Hono()
    /**
     * The plans no trade has been recorded from yet and no closure holds — derived by a join, never a status column
     * (Part 2 §9). Account-wide rather than per day: a plan written before the open is still open when the day moves on.
     * Each with which of its lines the chart draws (UX-11 item 3, D-1067) — in the answer that says which plans are open,
     * so the panel and the card's icon never read them apart from it (D-1005's reason).
     */
    .get('/accounts/:id/open-plans', (c) => {
      const account = accounts.getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)
      const lines = chartLinesOf(db, account.id)
      return c.json(listOpenPlans(db, account.id).map((plan): OpenPlan => ({ ...plan, chart_lines: lines.get(plan.id) ?? ALL_LINES })))
    })

    /**
     * The recorded trades with no plan that exactly one open plan of his fits (`planProposals`) — derived on the read,
     * like the open plans themselves. An account bound to no MetaTrader login has no broker day to place a plan in.
     */
    .get('/accounts/:id/plan-proposals', (c) => {
      const account = accounts.getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)
      const login = account.mt5_account_number
      const basis = login === null ? null : clockBasis(listOffsetsFor(db, account.id, login), null)
      return c.json(planProposals(listTicketedCards(db, account.id), listOpenPlans(db, account.id), basis))
    })

    /** "Link to this plan": empty → value, once (`linkTradeToPlan`). A refusal is its sentence, as a 400. */
    .post('/cards/:id/plan-link', zValidator('json', PlanLinkSchema), (c) => {
      const card = linkTradeToPlan(db, c.req.param('id'), c.req.valid('json').plan_id, nowIsoWithOffset(now()), BY_OWNER)
      return c.json(card, 201)
    })

    /** "I withdrew this plan" (spec §6): a closure of his own, at the moment he says so. */
    .post('/cards/:id/withdrawal', (c) => {
      const closure = withdrawPlan(db, c.req.param('id'), { id: newId(), at: nowIsoWithOffset(now()) }, BY_OWNER)
      return c.json(closure, 201)
    })

    /**
     * «منقضی شد» (UX-11A1 items 1 + 8, D-1029): its time ran out, by his word — refused on exactly the plans a withdrawal
     * is. Reversible ("Reopen"), so no confirmation (rule 6).
     */
    .post('/cards/:id/expiry', (c) => {
      const closure = closeOwn(db, c.req.param('id'), 'EXPIRED', { id: newId(), at: nowIsoWithOffset(now()) }, BY_OWNER)
      return c.json(closure, 201)
    })

    /**
     * "Reopen": a closure without evidence undone — his withdrawal, an expiry, or a plan that closed by itself (UX-11A1).
     * A broker closure is evidence and is refused. The path keeps its first name: the client and the frozen list read it.
     */
    .delete('/cards/:id/withdrawal', (c) => {
      reopenPlan(db, c.req.param('id'), BY_OWNER, nowIsoWithOffset(now()))
      return c.body(null, 204)
    })

    /**
     * «از دست رفت» (GREEN-3 B, D-685): a setup he saw and did not take — only an open plan. A journal write and nothing
     * else: what it would have done is read from MetaTrader's bars by the terminal's own route (`missed-verdict.ts`,
     * D-241), which the card asks for after this answers. Undoable, so no confirmation (rule 6).
     */
    .post('/cards/:id/missed', (c) => {
      const instant = now()
      return c.json(markMissed(db, c.req.param('id'), { utc: instant.toISOString(), withOffset: nowIsoWithOffset(instant) }, BY_OWNER), 201)
    })

    /** The mark taken back: open again, and the verdict with it. */
    .delete('/cards/:id/missed', (c) => c.json(unmarkMissed(db, c.req.param('id'), nowIsoWithOffset(now()), BY_OWNER)))

    /**
     * «تریگر زد» (UX-8 A2, D-978): a prep-born plan's trigger fired — the instant he pressed is stamped and «ارسال» is
     * unlocked (S1's `awaiting-trigger` lifts). Undoable, so no confirmation (rule 6): the card offers the undo for its
     * 15 seconds, and the server refuses it once an order was sent for the plan.
     */
    .post('/cards/:id/trigger', (c) => c.json(markTriggered(db, c.req.param('id'), now().toISOString()), 201))
    .delete('/cards/:id/trigger', (c) => c.json(unmarkTriggered(db, c.req.param('id'))))

    /**
     * «نمایش روی چارت» (PLAN-LINES-1, D-961): his mark for «Hamrah Prep» to draw the plan — not a card edit, as ★ is not.
     * The file follows on the loop's next tick (`server/plan-lines/pass.ts`). A card in the bin, another kind or none: 404.
     */
    .put('/cards/:id/show-on-chart', zValidator('json', ShowOnChartInputSchema), (c) => {
      const card = setShowOnChart(db, c.req.param('id'), c.req.valid('json').show_on_chart)
      return card === null ? c.json(notFound, 404) : c.json({ show_on_chart: card.show_on_chart })
    })

    /**
     * «پنل پلن‌ها»'s three switches (UX-11 item 3, D-1067, D-1068): the lines he wants drawn, the whole set — the plan's
     * switch and its lines written in one transaction; nothing left of the plan drawn is the plan off. Not a card edit.
     * Answers what is now stored, so the panel and the icon draw the server's state. A card in the bin, another kind or
     * none: 404.
     */
    .put('/cards/:id/chart-lines', zValidator('json', ChartLinesInputSchema), (c) => {
      const state = setChartLines(db, c.req.param('id'), c.req.valid('json'), drawsNothing, now().toISOString())
      return state === null ? c.json(notFound, 404) : c.json(state)
    })

    /**
     * The either/or groups of the account (PLAN-1, 0030): every alternative, with what has become of it — derived on
     * the read, like the open plans. Account-wide for their reason: an alternative written yesterday is still one today.
     */
    .get('/accounts/:id/scenarios', (c) => {
      const account = accounts.getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)
      return c.json(listScenarioMembers(db, account.id))
    })

    /**
     * "Either/or with this plan", or null to stand alone again. Not a PATCH: joining a group may write the other plan
     * too, in the same transaction (`scenario-group.ts`). A refusal is its sentence, as a 400.
     */
    .put('/cards/:id/scenario', zValidator('json', ScenarioInputSchema), (c) => {
      const members = setScenario(db, c.req.param('id'), c.req.valid('json').alternative_to, { newId, at: nowIsoWithOffset(now()) })
      return members === null ? c.json(notFound, 404) : c.json(members)
    })
}
