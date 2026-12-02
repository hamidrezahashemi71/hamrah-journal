import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { isSameMood } from '../../shared/day-mood/current.ts'
import { dayEndMs } from '../../shared/day-pause/rule.ts'
import { balanceShown, moodGate } from '../../shared/day-mood/gate.ts'
import { missedUrgeOpen } from '../../shared/day-mood/missed-urge.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { DayEndInputSchema } from '../../shared/schemas/day-end.ts'
import { DayPauseChoiceSchema } from '../../shared/schemas/day-pause.ts'
import { DayMoodInputSchema, type DayMoodsView, type DayRulesToday } from '../../shared/schemas/day-mood.ts'
import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { deleteDayEnd, getDayEnd } from '../repository/day-ends.ts'
import { pauseInForceAt } from '../repository/day-pauses.ts'
import { addDayMood, listDayMoods } from '../repository/day-moods.ts'
import { countAwaitingDayGate } from '../repository/executor-orders.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { lastMissedAt } from '../repository/plan-missed.ts'
import { isMutedToday } from '../repository/telegram-skips.ts'
import { r29MoodGate } from '../../shared/live-guard/r29-mood-gate.ts'
import { dayEdgeOf, headerCallDay, headerCallVerdict } from './account-broker-day.ts'
import { endTheDay, resumePause, startPause } from './day-pause.ts'

/**
 * **«حال و هوا» — the day's mood, read and set** (FIELD-1F, D-612, D-613). A journal read and a journal write: nothing
 * here reaches MetaTrader.
 *
 * - **Only the current broker day takes one**, by the context's own rule (`headerCallVerdict`, D-559): a past day shows
 *   its moods and takes none; a login whose clock was never measured is refused (`NO_CLOCK`).
 * - **Every change is a new row** (all kept); **the mood already in force writes nothing** — its note too is ignored
 *   (owner's answer Q3: only the mood is compared). The answer is the day's view either way.
 * - The instant is the server's own clock at the request, in UTC — never one the browser sends.
 */
export const DAY_MOOD_PATH = '/api/day-mood'

const Params = z.strictObject({ id: IdSchema, day: LocalDaySchema })
const AccountParam = z.strictObject({ id: IdSchema })

export function dayMoodRoutes({ db, now, newId }: { db: Db; now: () => Date; newId: () => string }) {
  const viewOf = (account: Account, day: string, instant: Date): DayMoodsView => {
    const verdict = headerCallVerdict(db, account, day, instant)
    return { day, rows: listDayMoods(db, account.id, day), refused: verdict === 'OK' ? null : verdict }
  }

  return new Hono()
    /**
     * Today's day rules (GREEN-2, D-666): the gate and the balance switch, on the header's own day — named, with the trading
     * day's end, by `dayEdgeOf` (`headerCallDay`'s reading; PAUSE-1, D-1122), so the day and its end are one answer.
     * A read: nothing is written, and the gate is derived from the rows every time — so a rollover clears it by itself.
     */
    .get('/accounts/:id/today', zValidator('param', z.strictObject({ id: IdSchema })), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const instant = now()
      const edge = dayEdgeOf(db, account, instant)
      const day = edge?.day ?? null
      const settings = getGuardSettings(db, account.id)
      const gated = day === null ? null : moodGate(listDayMoods(db, account.id, day), settings.end_moods)
      const ended = day === null ? null : getDayEnd(db, account.id, day)
      const missedAt = lastMissedAt(db, account.id)
      const today: DayRulesToday = {
        day,
        // His silence of R29's line for this broker day quiets the banner too (UX-8 B1); the gate itself is unchanged.
        gate: gated === null || day === null ? null : { mood: gated.mood, at: gated.at, silenced: isMutedToday(db, { account_id: account.id, broker_day: day, rule: r29MoodGate.id, subject: '' }) },
        balance_shown: balanceShown(settings.balance_intraday, account.account_type),
        day_end: ended === null ? null : { ended_by: ended.ended_by, at: ended.ended_at, note: ended.end_note },
        missed_urge: missedAt !== null && missedUrgeOpen(missedAt, instant, settings.missed_urge_minutes) ? { at: missedAt } : null,
        first_touch_warning: settings.first_touch_warning,
        pause: pauseInForceAt(db, account.id, instant.toISOString()), // PAUSE-1: in force now, by its own instants — no day to name
        live_orders: countAwaitingDayGate(db, account.id, instant.getTime()),
        trading_day: edge === null ? null : { ends_at: new Date(dayEndMs(edge)).toISOString(), clock: edge.clock },
      }
      return c.json(today)
    })
    /**
     * «پایان روز» (GREEN-3 D, D-683): his decision that today is over, on the header's own day — never a past one. A
     * second press answers the end already there: the first reason stands until he takes it back. The pause in force, if
     * any, ends with it — in the same transaction and instant, only when this press writes the end (PAUSE-1, D-1119).
     */
    .put('/accounts/:id/day-end', zValidator('param', z.strictObject({ id: IdSchema })), zValidator('json', DayEndInputSchema), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const instant = now()
      const day = headerCallDay(db, account, instant)
      if (day === null) return c.json({ refused: 'NO_CLOCK' } as const, 409)
      const { ended_by, note } = c.req.valid('json')
      const ended = endTheDay(db, account, day, { id: newId(), ended_at: instant.toISOString(), ended_by, end_note: note === '' ? null : note })
      return c.json(ended)
    })
    /** Taken back — today's only: a past day's end is what happened. */
    .delete('/accounts/:id/day-end', zValidator('param', z.strictObject({ id: IdSchema })), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const day = headerCallDay(db, account, now())
      if (day === null || !deleteDayEnd(db, account.id, day)) return c.json({ error: 'today is not ended' } as const, 409)
      return c.body(null, 204)
    })
    /**
     * **«مکث»** (PAUSE-1, D-1119; ruled 2026-11-25 15:42): a pause of today's trading day, by his choice — 201 the pause; 409
     * `{ refused }`: `NO_CLOCK`, `DAY_ENDED`, `PAUSED` (with the pause in force), `NOT_LATER`, `PAST_DAY_END`. One instant, read
     * here; the day and the end are the server's (`dayEdgeOf`). Orders in MetaTrader and open positions are never touched.
     */
    .put('/accounts/:id/day-pause', zValidator('param', AccountParam), zValidator('json', DayPauseChoiceSchema), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const started = startPause(db, account, c.req.valid('json'), now(), newId)
      return 'refused' in started ? c.json(started, 409) : c.json(started.pause, 201)
    })
    /** His play: the pause in force ends now (`OWNER`) — 204; none in force, 409 `NOT_PAUSED`, nothing written. */
    .delete('/accounts/:id/day-pause', zValidator('param', AccountParam), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const resumed = resumePause(db, account, now())
      return 'refused' in resumed ? c.json(resumed, 409) : c.body(null, 204)
    })
    .get('/accounts/:id/days/:day', zValidator('param', Params), (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(viewOf(account, day, now()))
    })
    .post('/accounts/:id/days/:day', zValidator('param', Params), zValidator('json', DayMoodInputSchema), (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const instant = now()
      const verdict = headerCallVerdict(db, account, day, instant)
      if (verdict !== 'OK') return c.json({ refused: verdict } as const, 409)
      const { mood, note, from } = c.req.valid('json')
      // One transaction: the read that finds the mood in force and the insert after it are one step. A result's answer is
      // written even when it repeats the mood in force — the row is the answer (UX-9 item 2, his Q4); the header's is not.
      db.transaction(() => {
        if (from === 'header' && isSameMood(listDayMoods(db, account.id, day), mood)) return
        addDayMood(db, { id: newId(), account_id: account.id, broker_day: day, at: instant.toISOString(), mood, note: note === '' ? null : note })
      })()
      return c.json(viewOf(account, day, instant))
    })
}

export type DayMoodAppType = ReturnType<typeof dayMoodRoutes>
