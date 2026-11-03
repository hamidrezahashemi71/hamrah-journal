import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { brokerDayOfUnix, brokerMidnight, DAY_SECONDS } from '../../shared/broker-day.ts'
import { positionOf } from '../../shared/live-guard/position-of.ts'
import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { TipSettingsSchema } from '../../shared/schemas/tip-settings.ts'
import { isFirstTip } from '../../shared/tips/seed-tips.ts'
import { TipAnswerInputSchema, TipPresenceQuerySchema, type TipCounts, type TipsToday } from '../../shared/tips/wire.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import { firedOnReview } from '../domain/tips/fired.ts'
import { getAccount } from '../repository/accounts.ts'
import { getDayReview, listSnapshots } from '../repository/day-reviews.ts'
import { answerImpression, impressionCountsByLesson, impressionCountsSince, listAllImpressions } from '../repository/lesson-impressions.ts'
import { listLessons } from '../repository/lessons.ts'
import { lookToday, showTips, shownTipsOf, tipPending, type TipDeps } from '../tips/look.ts'
import type { TipSettingsStore } from '../tips/settings-store.ts'
import { headerCallDay } from './account-broker-day.ts'

/**
 * **The mentor's tips** (MENTOR-1B) — the day page's read (with the page's presence) and its look, his one-press answer,
 * the settings and «درس‌ها»'s counts. Mounted beside the guard (`mountLiveGuard`), whose status says whether a position is open; mounted
 * whether its loop runs or not, so a test journal looks and answers as his does (it only never speaks in a window).
 */
export const TIPS_PATH = '/api/tips'

const AccountParam = z.strictObject({ id: IdSchema })

/** Monday of `day`'s week — «این هفته» on «درس‌ها» (R3); the day's label counted back, as a broker day is. */
export function weekStart(day: string): string {
  const midnight = brokerMidnight(day)
  return brokerDayOfUnix(midnight - ((new Date(midnight * 1000).getUTCDay() + 6) % 7) * DAY_SECONDS)
}

export function tipRoutes(deps: TipDeps & { readonly store: TipSettingsStore }) {
  const { db } = deps
  return new Hono()
    /**
     * **Today's tips, read** — on the account's broker day: the day's tips and whether a look would show one more now.
     * Writes nothing in the journal: its two hints (a dialog open, the theme) and the day's first look are memory only,
     * so a page that shows no tip sends nothing but GETs (`live-trade.spec`, `terminal.spec` hold it).
     */
    .get('/accounts/:id/today', zValidator('param', AccountParam), zValidator('query', TipPresenceQuerySchema), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const { busy, theme } = c.req.valid('query')
      if (busy !== undefined) deps.memory.report({ busy: busy === '1', theme: theme ?? deps.memory.theme() }, deps.now().getTime())
      const day = headerCallDay(db, account, deps.now())
      if (day === null) return c.json({ day: null, tips: [], pending: false } satisfies TipsToday)
      return c.json({ day, tips: shownTipsOf(db, account.id, day), pending: tipPending(deps, account, day) } satisfies TipsToday)
    })
    /** A look of today's page, sent when the read says one is due: the moments asked, each tip chosen written. */
    .post('/accounts/:id/look', zValidator('param', AccountParam), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const day = headerCallDay(db, account, deps.now())
      if (day === null) return c.json({ day: null, tips: [], pending: false } satisfies TipsToday)
      lookToday(deps, account, day)
      return c.json({ day, tips: shownTipsOf(db, account.id, day), pending: false } satisfies TipsToday)
    })
    /**
     * A reviewed day's look: GREEN_DAY_CLOSE, asked of its latest frozen facts (net R above zero, no level-3 alert) and
     * filed on that day — then the day's tips. A day with no review shows what it had.
     */
    .post('/accounts/:id/days/:day/review-look', zValidator('param', z.strictObject({ id: IdSchema, day: LocalDaySchema })), (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const review = getDayReview(db, account.id, day)
      const facts = review === null ? undefined : listSnapshots(db, review.id).at(-1)?.facts
      if (facts !== undefined) {
        const reasons = firedOnReview({ r_sum_hundredths: facts.trades.r_sum_hundredths, level3: facts.risk.alerts.some((alert) => alert.level === 3) })
        showTips(deps, account, day, reasons, positionOf(deps.status(), account.id))
      }
      return c.json({ day, tips: shownTipsOf(db, account.id, day), pending: false } satisfies TipsToday)
    })
    /** His answer, once: a second press keeps the first (409); the schema's trigger is the backstop. */
    .put('/impressions/:id/response', zValidator('param', AccountParam), zValidator('json', TipAnswerInputSchema), (c) => {
      const outcome = answerImpression(db, c.req.valid('param').id, c.req.valid('json').response, nowIsoWithOffset(deps.now()))
      if (outcome === 'NOT_FOUND') return c.json({ error: 'not found' } as const, 404)
      if (outcome === 'ALREADY') return c.json({ error: 'already answered' } as const, 409)
      return c.json({ answered: true } as const)
    })
    .get('/settings', (c) => c.json(deps.store.read()))
    .put('/settings', zValidator('json', TipSettingsSchema), (c) => {
      deps.store.write(c.req.valid('json'))
      return c.json(deps.store.read())
    })
    /** «درس‌ها»'s counts (R3): this week's showings, each lesson's own, and whether the journal waits for T2 (R2). */
    .get('/counts', (c) => {
      const from = weekStart(localDay(deps.now()))
      const counts: TipCounts = {
        week: { from, ...impressionCountsSince(db, from) },
        lessons: impressionCountsByLesson(db),
        waiting_for_first: listAllImpressions(db).length === 0 && !listLessons(db).some((lesson) => lesson.status === 'ACTIVE' && isFirstTip(lesson)),
      }
      return c.json(counts)
    })
}

export type TipsAppType = ReturnType<typeof tipRoutes>
