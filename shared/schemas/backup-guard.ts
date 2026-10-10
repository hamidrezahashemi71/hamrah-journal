import type { AlertEvent } from './alert-event.ts'
import type { AlertPush } from './alert-push.ts'
import type { GuardSettingsRow } from './guard-settings.ts'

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
  return issues
}
