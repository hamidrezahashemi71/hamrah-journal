import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import type { GuardStatus } from '../../shared/live-guard/status.ts'
import { ruleFindings } from '../../shared/survive/consistency.ts'
import { AiRulesSchema, DayRulesSchema, ExecRulesSchema, GuardThresholdsSchema, IdentitySettingsSchema, PlanBuildRulesSchema, PropRulesSchema } from '../../shared/schemas/guard-settings.ts'
import { NewsValueIdSchema } from '../../shared/schemas/news-ignore.ts'
import { LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { getAlert, listAlertsOfDay } from '../repository/alert-events.ts'
import { listPushesOfDay } from '../repository/alert-pushes.ts'
import { ignoreNews, listIgnoredNews, unignoreNews } from '../repository/news-ignores.ts'
import { listTelegramSendsOfDay } from '../repository/telegram-sends.ts'
import { listMutedTodayOfDay, listTelegramSkipsOfDay, muteToday, unmuteToday } from '../repository/telegram-skips.ts'
import { getGuardSettings, getVoices, saveAiRules, saveDayRules, saveExecRules, saveGuardThresholds, saveIdentity, savePlanBuildRules, savePropRules, saveVoice } from '../repository/guard-settings.ts'
import { VoiceSwitchSchema } from '../../shared/schemas/voice-settings.ts'
import { listPlanConditionsOfDay } from '../repository/plan-condition-events.ts'

interface LiveDeps {
  readonly db: Db
  readonly now: () => Date
  readonly status: () => GuardStatus
  /** His «خواندن دوباره» handed to the guard (D-1147): the count to wait for, or null while it is not watching this account. */
  readonly readNow: (accountId: string) => number | null
}

/**
 * **What the live guard fired and what it is doing, and its thresholds** (5L-A).
 *
 * **Nothing here reads MetaTrader.** The alerts are rows the guard's own loop wrote, and the status is handed in as a
 * function — so the page may re-read this every few seconds without one request ever reaching the terminal, and this
 * file imports nothing from `server/terminal/` or `server/live/` (D-241's isolation holds). «خواندن دوباره»'s ask is handed
 * in the same way (`readNow`): it raises a count the guard's next tick reads, and reaches nothing itself.
 *
 * Mounted at the start (`start/journal.ts`, through `live/mount.ts`), beside the terminal's routes, because the status belongs to the process that runs the loop.
 */
export function liveRoutes({ db, now, status, readNow }: LiveDeps) {
  return new Hono()
    /** The alerts of one of his day tabs, oldest first, beside what the guard is doing now. */
    .get('/accounts/:id/alerts', zValidator('query', z.strictObject({ day: LocalDaySchema })), (c) => {
      const id = c.req.param('id')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const { day } = c.req.valid('query')
      // `pushes`: what became of each level-2 and level-3 alert on its way to his phone (0019). A level-1 alert has none.
      // `telegram`: the same for Telegram (0032), and `ignored_news` the releases he marked «نادیده» (5L-D).
      // `telegram_skips` the alerts the gate held back, and `muted_today` the lines he muted for their broker day (FIELD-1C).
      // `rule_findings`: his rules against his prop's, worked from Settings at this read (SURVIVE-1, D-782) — never an
      // alert row, never sent anywhere, so the strip's line goes the moment a save fixes the field.
      // `plan_conditions`: the day's plans' rules that fired (SIG-A engine, D-860) — the strip's one calm line; a record
      // the engine wrote, never an alert row, never sent anywhere.
      return c.json({
        alerts: listAlertsOfDay(db, id, day), pushes: listPushesOfDay(db, id, day), telegram: listTelegramSendsOfDay(db, id, day),
        telegram_skips: listTelegramSkipsOfDay(db, id, day), muted_today: listMutedTodayOfDay(db, id, day),
        ignored_news: listIgnoredNews(db, id), guard: status(), rule_findings: ruleFindings(account, getGuardSettings(db, id)),
        plan_conditions: listPlanConditionsOfDay(db, id, day),
      })
    })
    /**
     * «ساکت کردن امروز» (FIELD-1C, D-585): this alert's rule and subject go to Telegram no more until its broker day ends.
     * The key is read from the stored alert, never from the page. Answers the day tab's mutes, as the alerts read does.
     */
    .put('/alerts/:alertId/mute-today', (c) => {
      const alert = getAlert(db, c.req.param('alertId'))
      if (alert === null) return c.json({ error: 'not found' } as const, 404)
      muteToday(db, alert, nowIsoWithOffset(now()))
      return c.json({ muted_today: listMutedTodayOfDay(db, alert.account_id, alert.day) })
    })
    .delete('/alerts/:alertId/mute-today', (c) => {
      const alert = getAlert(db, c.req.param('alertId'))
      if (alert === null) return c.json({ error: 'not found' } as const, 404)
      unmuteToday(db, alert)
      return c.json({ muted_today: listMutedTodayOfDay(db, alert.account_id, alert.day) })
    })
    /** «نادیده»: R22 and R23 say nothing more about this release (5L-D). The broker day is the release's, for reading. */
    .put('/accounts/:id/news/:valueId/ignore', zValidator('json', z.strictObject({ broker_day: LocalDaySchema })), (c) => {
      const id = c.req.param('id')
      const valueId = NewsValueIdSchema.safeParse(c.req.param('valueId'))
      if (getAccount(db, id) === null || !valueId.success) return c.json({ error: 'not found' } as const, 404)
      ignoreNews(db, { account_id: id, value_id: valueId.data, broker_day: c.req.valid('json').broker_day, created_at: nowIsoWithOffset(now()) })
      return c.json({ ignored_news: listIgnoredNews(db, id) })
    })
    .delete('/accounts/:id/news/:valueId/ignore', (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      unignoreNews(db, id, c.req.param('valueId'))
      return c.json({ ignored_news: listIgnoredNews(db, id) })
    })
    .get('/accounts/:id/guard-settings', (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(getGuardSettings(db, id))
    })
    /**
     * The account editor's thresholds, the whole set every time: a null is "off", so nothing is ever left as it was by
     * being left out. The day's rules are not among them — they are «قوانین روز»'s, below (D-668).
     */
    .put('/accounts/:id/guard-settings', zValidator('json', GuardThresholdsSchema), (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(saveGuardThresholds(db, id, c.req.valid('json'), nowIsoWithOffset(now())))
    })
    /** «قوانین روز» (GREEN-2): the most trades, the moods that end the day, the balance during it — all three every time. */
    .put('/accounts/:id/day-rules', zValidator('json', DayRulesSchema), (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(saveDayRules(db, id, c.req.valid('json'), nowIsoWithOffset(now())))
    })
    /** «قوانین پراپ» (PROP-1, PROP-2): the prop firm's rules — all ten every time; a null is "off" (D-679). */
    .put('/accounts/:id/prop-rules', zValidator('json', PropRulesSchema), (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(savePropRules(db, id, c.req.valid('json'), nowIsoWithOffset(now())))
    })
    /** «اجرا» (EXEC-1, PLAN-SWEEP): the executor's switch and what the day's first open does with yesterday's plans. */
    .put('/accounts/:id/exec-rules', zValidator('json', ExecRulesSchema), (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(saveExecRules(db, id, c.req.valid('json'), nowIsoWithOffset(now())))
    })
    /** «گفت‌وگو» (AI-1A): the model, the day's token budget and the time gates — never the key, which has its own route. */
    .put('/accounts/:id/ai-rules', zValidator('json', AiRulesSchema), (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(saveAiRules(db, id, c.req.valid('json'), nowIsoWithOffset(now())))
    })
    /** «قواعد پلن» (PLAN-3): the stop's ATR buffer by setup type, and K of «ورود دور از سطح پلن». */
    .put('/accounts/:id/plan-build-rules', zValidator('json', PlanBuildRulesSchema), (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(savePlanBuildRules(db, id, c.req.valid('json'), nowIsoWithOffset(now())))
    })
    /** «هویت و چالش» (SMB7-C, 0062): his identity sentence and the one-setup challenge's start — null is unwritten, off. */
    .put('/accounts/:id/identity', zValidator('json', IdentitySettingsSchema), (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(saveIdentity(db, id, c.req.valid('json'), nowIsoWithOffset(now())))
    })
    /** The account's two voices (DESK-NOTIFY-1, 0084) — the fill's sound and the signals' desktop notice, as stored. */
    .get('/accounts/:id/voices', (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(getVoices(db, id))
    })
    /** A speaker pressed (D-1097): one voice on or off — its own column only, never a form's; applied as pressed. */
    .put('/accounts/:id/voices', zValidator('json', VoiceSwitchSchema), (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      const { voice, on } = c.req.valid('json')
      return c.json(saveVoice(db, id, voice, on, nowIsoWithOffset(now())))
    })
    /**
     * **«خواندن دوباره»** (GUARD-READ-1 G1, D-1147; the plan's §3.7, Q1 = A): a whole read of MetaTrader at the guard's next
     * tick — the live state and the deals. **It reads nothing itself** (B3): it raises the guard's count in memory and answers
     * it, 202 `{ asked }`; the page counts the read done once the status's `deals_asked` reaches it. 409 while the guard is not
     * watching this account (off included) — there is no read to ask for.
     */
    .post('/accounts/:id/read-now', (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      const asked = readNow(id)
      return asked === null ? c.json({ refused: 'not-watching' } as const, 409) : c.json({ asked }, 202)
    })
}

export const LIVE_PATH = '/api/live'

/** How the start mounts it (`live/mount.ts`); the integration test mounts it the same way. */
export function mountLive(app: Hono, deps: LiveDeps): void {
  app.route(LIVE_PATH, liveRoutes(deps))
}

export type LiveAppType = ReturnType<typeof liveRoutes>
