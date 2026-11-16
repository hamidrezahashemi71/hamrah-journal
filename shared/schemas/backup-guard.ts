import type { AlertEvent, AlertVoid } from './alert-event.ts'
import type { AlertPush } from './alert-push.ts'
import type { DeletedTicket } from './deleted-ticket.ts'
import type { GuardSettingsRow } from './guard-settings.ts'
import type { NewsIgnore } from './news-ignore.ts'
import type { PriceAlert } from './price-alert.ts'
import type { ProfitLockDay, PyramidLegRow } from './pyramid-facts.ts'
import type { TelegramSend } from './telegram-send.ts'

/**
 * **What `journal.json`'s live-guard rows must satisfy before a restore touches anything** (0018, 5L-A). Beside
 * `backup-clock.ts` for its reason: refused here, as a sentence, rather than at step 4 as a constraint string after
 * the image files are already copied.
 *
 * - **A key once** — one settings row per account; one alert per id, and per rule, subject and step on a broker day
 *   (`alert_fires_once`).
 * - **Its account is in the file** — both foreign keys.
 * - **A push once, and its alert in the file** — `alert_pushes`' primary key and its foreign key (0019).
 */
export interface GuardIssue {
  readonly path: (string | number)[]
  readonly message: string
}

export function guardIssues(
  settings: readonly GuardSettingsRow[],
  alerts: readonly AlertEvent[],
  accountIds: ReadonlySet<string>,
  pushes: readonly AlertPush[] = [],
  voids: readonly AlertVoid[] = [],
): GuardIssue[] {
  const issues: GuardIssue[] = []
  const seen = new Set<string>()
  const once = (key: string, path: (string | number)[], what: string): void => {
    if (seen.has(key)) issues.push({ path, message: `${what} is in this backup twice — this backup is damaged` })
    seen.add(key)
  }
  const owned = (accountId: string, path: (string | number)[], what: string): void => {
    if (!accountIds.has(accountId)) issues.push({ path: [...path, 'account_id'], message: `${what} belongs to account ${accountId}, which is not in this backup` })
  }

  settings.forEach((row, index) => {
    once(`settings/${row.account_id}`, ['account_guard_settings', index], `the guard settings of account ${row.account_id}`)
    owned(row.account_id, ['account_guard_settings', index], 'a guard settings row')
  })
  alerts.forEach((alert, index) => {
    once(`alert/${alert.id}`, ['alert_events', index, 'id'], `alert ${alert.id}`)
    const key = `${alert.account_id}/${alert.broker_day}/${alert.rule}/${alert.subject}/${String(alert.step)}`
    once(`fired/${key}`, ['alert_events', index], `the alert ${key}`)
    owned(alert.account_id, ['alert_events', index], `alert ${alert.id}`)
  })
  const alertIds = new Set(alerts.map((alert) => alert.id))
  pushes.forEach((push, index) => {
    once(`push/${push.alert_id}`, ['alert_pushes', index], `the push of alert ${push.alert_id}`)
    if (!alertIds.has(push.alert_id)) issues.push({ path: ['alert_pushes', index, 'alert_id'], message: `a push belongs to alert ${push.alert_id}, which is not in this backup` })
  })
  // 0072 (D-1008): a void once per alert, and its alert in the file — the same two rules as a push.
  voids.forEach((row, index) => {
    once(`void/${row.alert_id}`, ['alert_voids', index], `the void of alert ${row.alert_id}`)
    if (!alertIds.has(row.alert_id)) issues.push({ path: ['alert_voids', index, 'alert_id'], message: `a void names alert ${row.alert_id}, which is not in this backup` })
  })
  return issues
}

/**
 * The same two rules for what the guard kept of pyramids and lock days (0021, 5L-B2): **a key once** — one leg per
 * position of an account, one lock day per broker day of an account — and **its account in the file**.
 */
export function pyramidFactIssues(
  legs: readonly PyramidLegRow[], lockDays: readonly ProfitLockDay[], accountIds: ReadonlySet<string>, deletedTickets: readonly DeletedTicket[] = [],
): GuardIssue[] {
  const issues: GuardIssue[] = []
  const seen = new Set<string>()
  const check = (key: string, accountId: string, path: (string | number)[], what: string): void => {
    if (seen.has(key)) issues.push({ path, message: `${what} is in this backup twice — this backup is damaged` })
    seen.add(key)
    if (!accountIds.has(accountId)) issues.push({ path: [...path, 'account_id'], message: `${what} belongs to account ${accountId}, which is not in this backup` })
  }
  legs.forEach((leg, index) => {
    check(`leg/${leg.account_id}/${String(leg.position_id)}`, leg.account_id, ['pyramid_legs', index], `the pyramid leg of position ${String(leg.position_id)}`)
  })
  lockDays.forEach((day, index) => {
    check(`lock/${day.account_id}/${day.broker_day}`, day.account_id, ['profit_lock_days', index], `the profit-lock day ${day.broker_day}`)
  })
  // 0022 (5L-B): a destroyed card's ticket — once per account and kind, as its primary key holds it.
  deletedTickets.forEach((row, index) => {
    check(`gone/${row.account_id}/${row.kind}/${row.mt5_ticket}`, row.account_id, ['deleted_card_tickets', index], `the destroyed card’s ticket ${row.mt5_ticket}`)
  })
  return issues
}

/**
 * **0032's three lists** (5L-D): a key once — an alert by its id, a release he set aside once per account, a Telegram
 * send once per alert — and each parent in the file: its account, the card a price alert names, the alert a send is of.
 */
export function liveExtraIssues(
  backup: {
    readonly price_alerts?: readonly PriceAlert[] | undefined
    readonly news_ignores?: readonly NewsIgnore[] | undefined
    readonly telegram_sends?: readonly TelegramSend[] | undefined
    readonly alert_events?: readonly AlertEvent[] | undefined
  },
  accountIds: ReadonlySet<string>,
  cardAccounts: ReadonlyMap<string, string>,
): GuardIssue[] {
  const issues: GuardIssue[] = []
  const seen = new Set<string>()
  const once = (key: string, path: (string | number)[], what: string): void => {
    if (seen.has(key)) issues.push({ path, message: `${what} is in this backup twice — this backup is damaged` })
    seen.add(key)
  }
  const missing = (path: (string | number)[], what: string): void => { issues.push({ path, message: `${what}, which is not in this backup` }) }

  ;(backup.price_alerts ?? []).forEach((alert, index) => {
    once(`price/${alert.id}`, ['price_alerts', index, 'id'], `price alert ${alert.id}`)
    if (!accountIds.has(alert.account_id)) missing(['price_alerts', index, 'account_id'], `price alert ${alert.id} belongs to account ${alert.account_id}`)
    const cardAccount = alert.card_id === null ? null : cardAccounts.get(alert.card_id)
    if (cardAccount === undefined) missing(['price_alerts', index, 'card_id'], `price alert ${alert.id} was set from card ${String(alert.card_id)}`)
    else if (cardAccount !== null && cardAccount !== alert.account_id) issues.push({ path: ['price_alerts', index, 'card_id'], message: `price alert ${alert.id} names a card of another account — this backup is damaged` })
  })
  ;(backup.news_ignores ?? []).forEach((row, index) => {
    once(`news/${row.account_id}/${row.value_id}`, ['news_ignores', index], `the release ${row.value_id} set aside on account ${row.account_id}`)
    if (!accountIds.has(row.account_id)) missing(['news_ignores', index, 'account_id'], `a release set aside belongs to account ${row.account_id}`)
  })
  const alertIds = new Set((backup.alert_events ?? []).map((alert) => alert.id))
  ;(backup.telegram_sends ?? []).forEach((send, index) => {
    once(`telegram/${send.alert_id}`, ['telegram_sends', index], `the Telegram send of alert ${send.alert_id}`)
    if (!alertIds.has(send.alert_id)) missing(['telegram_sends', index, 'alert_id'], `a Telegram send belongs to alert ${send.alert_id}`)
  })
  return issues
}
