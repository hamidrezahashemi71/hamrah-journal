import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { isSameMood } from '../../shared/day-mood/current.ts'
import { balanceShown, moodGate } from '../../shared/day-mood/gate.ts'
import { missedUrgeOpen } from '../../shared/day-mood/missed-urge.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { DayEndInputSchema } from '../../shared/schemas/day-end.ts'
import { DayMoodInputSchema, type DayMoodsView, type DayRulesToday } from '../../shared/schemas/day-mood.ts'
import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { addDayEnd, deleteDayEnd, getDayEnd } from '../repository/day-ends.ts'
import { addDayMood, listDayMoods } from '../repository/day-moods.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { lastMissedAt } from '../repository/plan-missed.ts'
import { isMutedToday } from '../repository/telegram-skips.ts'
import { r29MoodGate } from '../../shared/live-guard/r29-mood-gate.ts'
import { headerCallDay, headerCallVerdict } from './account-broker-day.ts'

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

export function dayMoodRoutes({ db, now, newId }: { db: Db; now: () => Date; newId: () => string }) {
  const viewOf = (account: Account, day: string, instant: Date): DayMoodsView => {
    const verdict = headerCallVerdict(db, account, day, instant)
    return { day, rows: listDayMoods(db, account.id, day), refused: verdict === 'OK' ? null : verdict }
  }

  return new Hono()
    /**
     * Today's day rules (GREEN-2, D-666): the gate and the balance switch, on the header's own day (`headerCallDay`).
     * A read: nothing is written, and the gate is derived from the rows every time — so a rollover clears it by itself.
     */
    .get('/accounts/:id/today', zValidator('param', z.strictObject({ id: IdSchema })), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const day = headerCallDay(db, account, now())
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
        missed_urge: missedAt !== null && missedUrgeOpen(missedAt, now(), settings.missed_urge_minutes) ? { at: missedAt } : null,
        first_touch_warning: settings.first_touch_warning,
      }
      return c.json(today)
    })
    /**
     * «پایان روز» (GREEN-3 D, D-683): his decision that today is over, on the header's own day — never a past one. A
     * second press answers the end already there: the first reason stands until he takes it back.
     */
    .put('/accounts/:id/day-end', zValidator('param', z.strictObject({ id: IdSchema })), zValidator('json', DayEndInputSchema), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const instant = now()
      const day = headerCallDay(db, account, instant)
      if (day === null) return c.json({ refused: 'NO_CLOCK' } as const, 409)
      const { ended_by, note } = c.req.valid('json')
      const ended = db.transaction(() =>
        getDayEnd(db, account.id, day) ?? addDayEnd(db, { id: newId(), account_id: account.id, broker_day: day, ended_at: instant.toISOString(), ended_by, end_note: note === '' ? null : note }))()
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
