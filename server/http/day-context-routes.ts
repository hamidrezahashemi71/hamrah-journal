import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { callsFor, referenceCalls } from '../../shared/day-context/alignment.ts'
import { bucketRows, suggestion, type ClosedTrade } from '../../shared/day-context/v2.ts'
import { definitionFor } from '../../shared/instrument-definition.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { DayContextInputSchema, type DayContextsView } from '../../shared/schemas/day-context.ts'
import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import { tradeOutcome } from '../../shared/trade-outcome.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listLiveCardsFrom } from '../repository/card-batch.ts'
import { getContextProposal } from '../repository/context-proposals.ts'
import { addDayContext, listDayContexts, listDayContextsBetween } from '../repository/day-contexts.ts'
import { listInstruments } from '../repository/instruments.ts'
import { daySymbolsOf } from '../repository/day-symbols.ts'
import { definedSymbolsInOrder } from '../repository/latest-symbol.ts'
import { isTrade } from '../domain/day-review/input.ts'
import { headerCallDay, headerCallVerdict } from './account-broker-day.ts'
import { measureRecheck, stillWatched, type RecheckDeps } from './day-context-recheck.ts'

/**
 * **«ساختار روز» — the day's context, read and set** (CTX-1, D-559).
 *
 * - **Only the current broker day takes a call** (`headerCallVerdict`, owner's ruling — the mood's rule too, D-613): the
 *   account's broker day by its measured clock; his own local day for an account bound to no login — it still sizes in
 *   the calculator, and its "today" is his. A login whose clock was never measured has no broker day yet, and is refused
 *   (`NO_CLOCK`): a call filed under his day would be one the guard, which reads by the broker's day, never sees
 *   (`data-integrity-reviewer`).
 * - **A change is a new row**: the earlier call stays, because a fill made before it is judged by it.
 * - The instant is the server's own clock at the request, never one the browser sends.
 * - **The day's 09:30 proposal rides along** (SIG-A item 1, D-855) — a reading of the morning's bars, shown beside his
 *   call and accepted only by his press, which posts a normal call here. It is never the context in force.
 * - **Every call says where it came from** (`source`, 0075, UX-10B, D-1019). A proposal's is refused unless it is the day's
 *   proposal. **An adopted re-check is measured again here**: the label written is the server's own reading and the
 *   browser sends no instant. Everything after the bars are read is one synchronous step under one clock reading — the
 *   day judged again, the guard still on that login, the day's latest call the one seen before the read (a call he
 *   made meanwhile wins) — and that instant is both the measured moment and the adoption's.
 * - **A call is one symbol's** (DAY-SYMBOLS-1, D-1216, D-1218): the body names a symbol the account defines (else 400);
 *   a proposal's only the proposal's symbol, a re-check's only the symbol whose bars it read, which is the one written.
 *   «The day's latest call» is that symbol's: another symbol's call never changes it. The view lists the day's symbols
 *   (`daySymbolsOf`), the day's own first.
 */
export const DAY_CONTEXT_PATH = '/api/day-context'

const Params = z.strictObject({ id: IdSchema, day: LocalDaySchema })

export function dayContextRoutes({ db, now, newId, recheck }: { db: Db; now: () => Date; newId: () => string; recheck?: RecheckDeps }) {
  const viewOf = (account: Account, day: string, instant: Date): DayContextsView => {
    const verdict = headerCallVerdict(db, account, day, instant)
    const proposal = getContextProposal(db, account.id, day)
    return {
      day, rows: listDayContexts(db, account.id, day), refused: verdict === 'OK' ? null : verdict, proposal,
      symbols: daySymbolsOf(db, account, day), several_defined: listInstruments(db, account.id).length > 1,
    }
  }

  /** The symbol's latest call of the day — its own, or one from before 0095 that names none (`callsFor`). */
  const latestCall = (accountId: string, day: string, symbol: string) => callsFor(listDayContexts(db, accountId, day), symbol).at(-1)

  /** Every closed #trade of the account that has an R, as v2 reads it — R is the card's own (`tradeOutcome`). */
  const closedTrades = (accountId: string): ClosedTrade[] => {
    const cards = listLiveCardsFrom(db, accountId, '0000-01-01')
    const instruments = listInstruments(db, accountId)
    return cards.filter(isTrade).flatMap((trade) => {
      if (trade.direction === null) return []
      const outcome = tradeOutcome(trade, cards.filter((card) => card.settles_card_id === trade.id), definitionFor(instruments, trade.symbol) ?? undefined)
      return outcome.state === 'closed' && outcome.r_hundredths !== null
        ? [{ direction: trade.direction, day: trade.day, occurred_at: trade.occurred_at, r_hundredths: outcome.r_hundredths }]
        : []
    })
  }

  return new Hono()
    /**
     * «پیشنهاد از آمار» (v2, D-563): per bucket, the weight his own closed trades suggest and the two counts that gate
     * it. Computation only — nothing is stored, nothing is applied; the Settings form offers it beside his v1 weight.
     * An adopted re-check is left out: a reading taken mid-session is partly hindsight (UX-10B, D-1019).
     */
    .get('/accounts/:id/suggestion', zValidator('param', z.strictObject({ id: IdSchema })), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const rows = bucketRows(closedTrades(account.id), referenceCalls(listDayContextsBetween(db, account.id, '0000-01-01', '9999-12-31')))
      return c.json({ RANGE: suggestion(rows, 'RANGE'), AGAINST: suggestion(rows, 'AGAINST') })
    })
    /** The current day's calls, by the server's own clock — what the calculator and the sizing panel size by. */
    .get('/accounts/:id/today', zValidator('param', z.strictObject({ id: IdSchema })), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const instant = now()
      return c.json(viewOf(account, headerCallDay(db, account, instant) ?? localDay(instant), instant))
    })
    .get('/accounts/:id/days/:day', zValidator('param', Params), (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(viewOf(account, day, now()))
    })
    /** «بررسی دوبارهٔ ساختار»: the last 102 closed M5 bars, measured now and stored nowhere (UX-10B item 8, D-1019). */
    .get('/accounts/:id/days/:day/recheck', zValidator('param', Params), async (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      return c.json((await measureRecheck(recheck, account, day, now)).answer)
    })
    .post('/accounts/:id/days/:day', zValidator('param', Params), zValidator('json', DayContextInputSchema), async (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const input = c.req.valid('json')
      if (!definedSymbolsInOrder(db, account.id).includes(input.symbol)) return c.json({ error: 'NOT_DEFINED' } as const, 400)

      if (input.source === 'RECHECK') {
        const seen = latestCall(account.id, day, input.symbol)?.id ?? null
        const measured = await measureRecheck(recheck, account, day, now)
        // Nothing is awaited from here on: one clock reading, and no other request can run between the checks and the write.
        const instant = now()
        const current = getAccount(db, id) // its login may have been edited, or the account deleted, during the read
        if (current === null) return c.json({ error: 'not found' } as const, 404)
        const verdict = headerCallVerdict(db, current, day, instant)
        if (verdict !== 'OK') return c.json({ refused: verdict } as const, 409)
        if (!measured.answer.ok) return c.json({ refused: 'RECHECK_UNREAD', recheck: measured.answer } as const, 409)
        if (!stillWatched(recheck, current.id, measured.login)) return c.json({ refused: 'RECHECK_UNREAD', recheck: { ok: false, reason: 'NOT_WATCHED' } } as const, 409)
        // A re-check is a call about the symbol whose bars it read: posted as another, it would file that one's reading under it.
        if (input.symbol !== measured.answer.symbol) return c.json({ error: 'NOT_THE_RECHECKS_SYMBOL' } as const, 400)
        // A clock stepped back behind the latest call would file the adoption before it, and it would never be in force.
        const latest = latestCall(current.id, day, measured.answer.symbol)
        if ((latest?.id ?? null) !== seen || (latest !== undefined && Date.parse(latest.set_at) > instant.getTime())) return c.json({ refused: 'CALL_CHANGED', view: viewOf(current, day, instant) } as const, 409)
        if (measured.answer.label !== input.context) return c.json({ refused: 'RECHECK_CHANGED', recheck: measured.answer } as const, 409)
        const at = nowIsoWithOffset(instant)
        // The symbol whose bars were measured — the proposal's — never the one posted.
        addDayContext(db, { id: newId(), account_id: current.id, day, context: input.context, set_at: at, note: input.note, source: 'RECHECK', measured_at: at, symbol: measured.answer.symbol })
        return c.json(viewOf(current, day, instant))
      }

      const instant = now()
      const verdict = headerCallVerdict(db, account, day, instant)
      if (verdict !== 'OK') return c.json({ refused: verdict } as const, 409)
      if (input.source === 'PROPOSAL') {
        const proposal = getContextProposal(db, account.id, day)
        if (proposal !== null && proposal.symbol !== input.symbol) return c.json({ error: 'NOT_THE_PROPOSALS_SYMBOL' } as const, 400)
        if (proposal?.label !== input.context) return c.json({ refused: 'NOT_THE_PROPOSAL' } as const, 409)
      }
      addDayContext(db, { id: newId(), account_id: account.id, day, context: input.context, set_at: nowIsoWithOffset(instant), note: input.note, source: input.source, symbol: input.symbol })
      return c.json(viewOf(account, day, instant))
    })
}

export type DayContextAppType = ReturnType<typeof dayContextRoutes>
