import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import {
  heartbeatFileOf, TOKEN,
} from '../../shared/executor/protocol.ts'
import { parseHeartbeat } from '../../shared/executor/protocol-read.ts'
import type { PendingRead } from '../../shared/live-guard/exposure.ts'
import type { PresentQuote } from '../../shared/quote.ts'
import { ExtendBodySchema, SendBodySchema, SendConditionsSchema, type SendConditions } from '../../shared/schemas/exec-send.ts'
import { SettleSaidSchema } from '../../shared/schemas/exec-settle.ts'
import { PlanDraftSchema } from '../../shared/schemas/plan-draft.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import type { ExecFiles } from '../executor/exec-files.ts'
import { previewPlan } from '../executor/plan-gates.ts'
import { replaceOrder, replacePreview, type ReplaceWait } from '../executor/replace.ts'
import { alternativeFilled, cancelSend, extend, preflight, send, sentNow, settleByOwner, type ExecutorDeps, type PressReads } from '../executor/service.ts'
import type { ExecutorTokenStore } from '../executor/token-store.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import type { QuoteSource } from '../terminal/quote-source.ts'
import { lendOwnOrders } from './own-orders-door.ts'
import { judgedQuote } from './quote.ts'
import { NO_STORE, revealRefused } from './reveal-guard.ts'
import { getAccount } from '../repository/accounts.ts'
import { getCard } from '../repository/cards.ts'
import { getExecutorOrder, listOrdersOfPlan } from '../repository/executor-orders.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { levelLinesOfCard } from '../repository/plan-chart.ts'

/**
 * **The plan executor's routes** (EXEC-1 items 3, 4, 6, 7) — `/api/executor`. The dialog's read (every gate, writes
 * nothing), his confirmed send, his «لغو سفارش», a plan's orders for its status line, and Settings → «حساب»'s line:
 * the switch, the EA's heartbeat, the token set or not. **The token goes in, never out**: the answer says whether one
 * is set and its last four characters (C2, as Telegram's).
 */
const notFound = { error: 'not found' } as const
const id = zValidator('param', z.strictObject({ id: IdSchema }))
const orderId = zValidator('param', z.strictObject({ id: z.string().regex(/^[0-9a-z]{8}$/) }))
const TokenSchema = z.strictObject({ token: z.string().regex(TOKEN, 'expected 16 to 64 letters, digits, - or _') })

/**
 * **The Bid for a price cancel** (UX-10C, D-1016) — read only when he asked for one, through the calculator's own rule
 * (`judgedQuote`: his login, the symbol at its scale, the quote's own age). Absent is null, and the price row says so.
 */
async function bidFor(deps: ExecutorDeps & { readonly quotes: QuoteSource }, planId: string, input: SendConditions, signal: AbortSignal): Promise<PresentQuote | null> {
  if (input.cancel_price === undefined) return null
  const plan = getCard(deps.db, planId)
  const account = plan === null ? null : getAccount(deps.db, plan.account_id)
  if (plan?.symbol == null || account === null) return null
  const answer = await judgedQuote(deps.quotes, deps.db, account, plan.symbol, deps.now, signal)
  return answer.state === 'present' ? answer : null
}

/**
 * **What MetaTrader holds waiting, read at the press** (RISK-FRAME-1 session 2, D-1209; the plan's §2.5) — the terminal page's
 * own read (`GET /snapshot`, uncached, under its own bound), at every preflight and send and at both halves of a replace. Every
 * way of not reading it is `absent`, and every gate that counts it says ✖ — never ✓: no connector, no terminal, a terminal
 * not connected to its server, an answer not in the snapshot's shape. Only a read: it asks MetaTrader nothing else.
 */
async function pendingsFor(terminal: Pick<TerminalSource, 'read'>, signal: AbortSignal): Promise<PendingRead> {
  const reading = await terminal.read(signal)
  if (reading.state === 'absent') return { state: 'absent', reason: reading.reason }
  if (reading.state === 'unreadable') return { state: 'absent', reason: 'unreadable' }
  const { snapshot } = reading
  if (!snapshot.terminal.connected) return { state: 'absent', reason: 'disconnected' }
  return { state: 'read', login: snapshot.account.number, orders: snapshot.orders, positions: snapshot.positions }
}

type RouteDeps = ExecutorDeps & { readonly quotes: QuoteSource; readonly terminal: Pick<TerminalSource, 'read'> }

/**
 * Both reads of a press, made before the judging (`PressReads`): the Bid when he asked for a price cancel, the waiting list
 * always — and, before either is awaited, the ledger's rows still SENT, so an order the EA answers while MetaTrader is read is
 * counted still (data-integrity-reviewer, SEVERE, on commits 7–9; `pendingFactsOf`).
 */
async function readsFor(deps: RouteDeps, planId: string, input: SendConditions, signal: AbortSignal): Promise<PressReads> {
  const sent_before = sentNow(deps.db)
  const [bid, pendings] = await Promise.all([bidFor(deps, planId, input, signal), pendingsFor(deps.terminal, signal)])
  return { bid, pendings, sent_before }
}

/**
 * **S7's key for a plan, as its send dialog would say it now** (PLAN-DUP-1, D-1116) — the dialog's own read, every gate judged
 * by the same call, so the two cannot read two different days; null when there is no such plan to read. Writes nothing.
 */
export function ownOrdersKeyFor(deps: ExecutorDeps, planId: string): string | null {
  const read = preflight(deps, planId)
  if (read === null || 'bad' in read) return null
  return read.verdict.rows.find((row) => row.gate === 'S7')?.reason.key ?? null
}

export function executorRoutes(deps: RouteDeps & { readonly files: ExecFiles; readonly token: ExecutorTokenStore; readonly replaceWait?: ReplaceWait }) {
  lendOwnOrders(deps.db, { key: (planId) => ownOrdersKeyFor(deps, planId), alternativeFilled: (planId) => alternativeFilled(deps, planId) })
  return new Hono()
    /** The dialog's read, with his conditions as they stand (UX-10C): every gate, every condition, the numbers. Writes nothing. */
    .get('/plans/:id/preflight', id, zValidator('query', SendConditionsSchema), async (c) => {
      const planId = c.req.valid('param').id
      const input = c.req.valid('query')
      const answer = preflight(deps, planId, input, await readsFor(deps, planId, input, c.req.raw.signal))
      if (answer === null) return c.json(notFound, 404)
      // What the dialog's two «روی چارت» open on: the plan's two level lines as stored (CHART-1, D-1135).
      return 'bad' in answer ? c.json({ error: answer.bad }, 400) : c.json({ ...answer, chart_lines: levelLinesOfCard(deps.db, planId) })
    })

    /** The plan form's live rows (PLAN-2 item 3): S1–S6 of an unsaved draft. A read with a body — it writes nothing. */
    .post('/plan-gates', zValidator('json', PlanDraftSchema), (c) => {
      const answer = previewPlan(deps, c.req.valid('json'))
      return answer === null ? c.json(notFound, 404) : c.json(answer)
    })

    /** His confirmed press. Every gate and condition judged again now; a ✖ writes nothing and answers the rows (409). */
    .post('/plans/:id/send', id, zValidator('json', SendBodySchema), async (c) => {
      const planId = c.req.valid('param').id
      // `chart_lines` is the send dialog's alone: absent, nothing of the chart is written (D-1135).
      const { chart_lines: chartLines, ...input } = c.req.valid('json')
      const outcome = send(deps, planId, input, await readsFor(deps, planId, input, c.req.raw.signal), chartLines === undefined ? {} : { chartLines })
      if (!('refused' in outcome)) return c.json(outcome, 201)
      if (outcome.refused === 'not-found') return c.json(notFound, 404)
      return outcome.refused === 'bad-input' ? c.json({ error: outcome.detail }, 400) : c.json(outcome, 409)
    })

    /**
     * **«تمدید…»** (SCAN-2, D-1268): an expired plan opened again with a new time. The journal alone is written — no order, no
     * request file; a plan that may not be extended, or a time that will not do, is 409 with why.
     */
    .post('/plans/:id/extend', id, zValidator('json', ExtendBodySchema), (c) => {
      const outcome = extend(deps, c.req.valid('param').id, c.req.valid('json').until)
      if (!('refused' in outcome)) return c.json(outcome)
      return outcome.refused === 'not-found' ? c.json(notFound, 404) : c.json(outcome, 409)
    })

    .get('/plans/:id/orders', id, (c) => c.json(listOrdersOfPlan(deps.db, c.req.valid('param').id)))

    /** «لغو سفارش»: one CANCEL a live order, both halves of a two-target send (D-1239) — a new one once its cancel is spent (D-1087). */
    .post('/orders/:id/cancel', orderId, (c) => {
      const order = getExecutorOrder(deps.db, c.req.valid('param').id)
      if (order === null) return c.json(notFound, 404)
      const outcome = cancelSend(deps, order)
      if ('refused' in outcome) return c.json(outcome, 409)
      return c.json(getExecutorOrder(deps.db, order.id), 201)
    })

    /** **A live order's conditions, changed** (UX-11 item 11, D-1036) — the dialog's read: the send that would replace it. */
    .get('/orders/:id/replace', orderId, zValidator('query', SendConditionsSchema), async (c) => {
      const order = getExecutorOrder(deps.db, c.req.valid('param').id)
      if (order?.plan_card_id == null) return c.json(notFound, 404)
      const input = c.req.valid('query')
      const answer = replacePreview(deps, order.id, input, await readsFor(deps, order.plan_card_id, input, c.req.raw.signal))
      if (answer === null) return c.json(notFound, 404)
      if ('refused' in answer) {
        if (answer.refused === 'not-found') return c.json(notFound, 404)
        return answer.refused === 'bad-input' ? c.json({ error: answer.detail }, 400) : c.json(answer, 409)
      }
      return 'bad' in answer ? c.json({ error: answer.bad }, 400) : c.json(answer)
    })

    /**
     * His one press: judged as a send (a ✖ writes nothing, 409), then the cancel, then the same plan sent again once the
     * order is gone — the server finishes both halves whether or not the browser waits (`replace.ts`). The Bid and the
     * waiting list are read with no signal of the request's, for the same reason — at the press, and again before the second send.
     */
    .post('/orders/:id/replace', orderId, zValidator('json', SendConditionsSchema), async (c) => {
      const order = getExecutorOrder(deps.db, c.req.valid('param').id)
      if (order?.plan_card_id == null) return c.json(notFound, 404)
      const planId = order.plan_card_id
      const input = c.req.valid('json')
      const outcome = await replaceOrder(deps, order.id, input, () => readsFor(deps, planId, input, new AbortController().signal), deps.replaceWait)
      if ('bad' in outcome) return c.json({ error: outcome.bad }, 400)
      if ('refused' in outcome) {
        if (outcome.refused === 'not-found') return c.json(notFound, 404)
        return outcome.refused === 'bad-input' ? c.json({ error: outcome.detail }, 400) : c.json(outcome, 409)
      }
      return outcome.outcome === 'sent' ? c.json(outcome, 201) : c.json(outcome, 200)
    })

    /**
     * **His word on a send MetaTrader answered unclearly** (EXEC-SENT-1, D-1105): «در متاتریدر نیست», or «هست» with its number.
     * The ledger alone is written; 409 `settled` (the journal's read already says what became of it) or `not-a-candidate`.
     */
    .post('/orders/:id/settle', orderId, zValidator('json', SettleSaidSchema), (c) => {
      const outcome = settleByOwner(deps, c.req.valid('param').id, c.req.valid('json'))
      if (!('refused' in outcome)) return c.json(outcome)
      return outcome.refused === 'not-found' ? c.json(notFound, 404) : c.json(outcome, 409)
    })

    /** Settings → «حساب»: the switch as stored, the EA's last heartbeat for this login, and whether a token is set. */
    .get('/accounts/:id', id, (c) => {
      const account = getAccount(deps.db, c.req.valid('param').id)
      if (account === null) return c.json(notFound, 404)
      const login = account.mt5_account_number
      const name = login === null ? null : heartbeatFileOf(login)
      const text = name === null ? null : deps.files.read(name)
      const beat = text === null ? null : parseHeartbeat(text)
      const modified = name === null ? null : deps.files.modifiedMs(name)
      const token = deps.token.read()
      return c.json({
        executor_enabled: getGuardSettings(deps.db, account.id).executor_enabled,
        login,
        heartbeat: beat === null || modified === null ? null : { ...beat, age_ms: Math.max(0, deps.now().getTime() - modified) },
        token: token === null ? { set: false as const } : { set: true as const, last4: token.slice(-4) },
      })
    })

    /**
     * **The token itself, on his press of the eye or the copy icon** (UX-7 item 1, D-846) — the one answer that carries
     * it, because it must be pasted into the EA's input. Never in the status above, never cached, refused without the
     * reveal header or from a name other than this machine's (`reveal-guard.ts`).
     */
    .get('/token', (c) => {
      const refused = revealRefused(c)
      if (refused !== null) return refused
      const token = deps.token.read()
      return token === null ? c.json({ error: 'no token is set' } as const, 404) : c.json({ token }, 200, NO_STORE)
    })

    /** The shared token, into `data/secrets/` — the answer never carries it. */
    .put('/token', zValidator('json', TokenSchema), (c) => {
      const { token } = c.req.valid('json')
      deps.token.write(token)
      return c.json({ set: true as const, last4: token.slice(-4) })
    })
}

export const EXECUTOR_PATH = '/api/executor'
export type ExecutorAppType = ReturnType<typeof executorRoutes>
