import { hc } from 'hono/client'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import type { Finding } from '../../../shared/survive/consistency.ts'
import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { AlertPush } from '../../../shared/schemas/alert-push.ts'
import type { PlanConditionEvent } from '../../../shared/schemas/plan-condition.ts'
import type { DayRules, ExecRules, GuardSettings, GuardThresholds, PropRules } from '../../../shared/schemas/guard-settings.ts'
import type { MutedToday, TelegramSkip } from '../../../shared/schemas/telegram-prefs.ts'
import type { TelegramSend } from '../../../shared/schemas/telegram-send.ts'
import type { LiveAppType } from '../../../server/http/live-routes.ts'
import { unwrap } from '../../app/useResource.ts'
import { announced } from '../../app/dayChanged.ts'

/**
 * What the live guard fired on a day, and what it is doing now (5L-A). A typed client built from the route's own
 * type, because it is mounted beside the app rather than inside it — D-007's guarantee, kept.
 *
 * **A journal read: it never reaches MetaTrader.** The server's own loop does that; this only reads the rows it wrote.
 */
const live = hc<LiveAppType>('/api/live')

export interface AlertsAnswer {
  alerts: AlertEvent[]
  /** What became of each level-2 and level-3 alert on its way to his phone. */
  pushes: AlertPush[]
  /** What became of each alert sent to Telegram (5L-D part C). */
  telegram: TelegramSend[]
  /** The alerts the gate kept from Telegram, and why (FIELD-1C) — counted on a collapsed line. */
  telegram_skips: TelegramSkip[]
  /** The rules and subjects he muted for the rest of their broker day — «ساکت کردن امروز» (FIELD-1C). */
  muted_today: MutedToday[]
  /** The high-impact releases he marked «نادیده» on this account (5L-D). */
  ignored_news: string[]
  guard: GuardStatus
  /** «سازگاری قوانین»: his rules against his prop's, from Settings at the read (SURVIVE-1). Absent from an older server. */
  rule_findings?: Finding[]
  /** The day's plans' rules that fired (SIG-A engine, D-860) — the strip's one calm line. Absent from an older server. */
  plan_conditions?: PlanConditionEvent[]
}

/**
 * Fired after a save that can change «سازگاری قوانین» — «قوانین پراپ», the thresholds, the account editor — so the
 * strip reads again at once instead of on its next beat (SURVIVE-1: "the line disappears the moment the field is fixed").
 */
export const RULES_CHANGED = 'hamrah:rules'
export const announceRulesChanged = (): void => {
  window.dispatchEvent(new Event(RULES_CHANGED))
}

/** The thresholds stored for an account — his current rules when he has never saved the form. */
export async function readGuardSettings(accountId: string, signal: AbortSignal): Promise<GuardSettings> {
  return unwrap<GuardSettings>(await live.accounts[':id']['guard-settings'].$get({ param: { id: accountId } }, { init: { signal } }))
}

/** The account editor's thresholds, the whole set every time: a null is "off". Answers what was stored. */
export async function saveGuardSettings(accountId: string, thresholds: GuardThresholds): Promise<GuardSettings> {
  return announced(unwrap<GuardSettings>(await live.accounts[':id']['guard-settings'].$put({ param: { id: accountId }, json: thresholds })))
}

/** «قوانین روز»'s three rules (GREEN-2, D-668), all three every time. Answers what was stored. */
export async function saveDayRules(accountId: string, rules: DayRules): Promise<GuardSettings> {
  return announced(unwrap<GuardSettings>(await live.accounts[':id']['day-rules'].$put({ param: { id: accountId }, json: rules })))
}

/** «قوانین پراپ»'s rules (PROP-1, PROP-2; D-679), all ten every time. Answers what was stored. */
export async function savePropRules(accountId: string, rules: PropRules): Promise<GuardSettings> {
  return announced(unwrap<GuardSettings>(await live.accounts[':id']['prop-rules'].$put({ param: { id: accountId }, json: rules })))
}

/** «اجرا» (EXEC-1, PLAN-SWEEP): the executor's switch and what the day's first open does with yesterday's plans. */
export async function saveExecRules(accountId: string, rules: ExecRules): Promise<GuardSettings> {
  return announced(unwrap<GuardSettings>(await live.accounts[':id']['exec-rules'].$put({ param: { id: accountId }, json: rules })))
}

/** «نادیده» on a release, or taken back. Answers the account's releases set aside. */
export async function setNewsIgnored(accountId: string, valueId: string, brokerDay: string, ignored: boolean): Promise<{ ignored_news: string[] }> {
  const route = live.accounts[':id'].news[':valueId'].ignore
  const param = { id: accountId, valueId }
  return announced(unwrap<{ ignored_news: string[] }>(ignored ? await route.$put({ param, json: { broker_day: brokerDay } }) : await route.$delete({ param })))
}

/** «ساکت کردن امروز» on this alert's line, or taken back. Answers the day tab's mutes. */
export async function setMutedToday(alertId: string, muted: boolean): Promise<{ muted_today: MutedToday[] }> {
  const route = live.alerts[':alertId']['mute-today']
  const param = { alertId }
  return announced(unwrap<{ muted_today: MutedToday[] }>(muted ? await route.$put({ param }) : await route.$delete({ param })))
}

export async function readAlerts(accountId: string, day: string, signal: AbortSignal): Promise<AlertsAnswer> {
  return unwrap<AlertsAnswer>(await live.accounts[':id'].alerts.$get({ param: { id: accountId }, query: { day } }, { init: { signal } }))
}
