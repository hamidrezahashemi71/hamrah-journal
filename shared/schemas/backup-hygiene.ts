import type { Reminder } from './reminder.ts'
import type { TelegramMute, TelegramPrefsRow, TelegramSkip } from './telegram-prefs.ts'
import type { TelegramSend } from './telegram-send.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **0035's four lists in a backup** (FIELD-1C, D-584…D-587), judged before a restore touches anything — the *when*
 * argument of `BackupSchema`. Each key once, as its table holds it; each parent in the file: a reminder's card, a
 * skip's alert, a mute's account. And the two rules that are not a key: **one open reminder per card**
 * (`uq_reminder_open_per_card`), and **a send or a skip for an alert, never both** — the gate decides once.
 */
export function hygieneIssues(
  backup: {
    readonly reminders?: readonly Reminder[] | undefined
    readonly telegram_skips?: readonly TelegramSkip[] | undefined
    readonly telegram_sends?: readonly TelegramSend[] | undefined
    readonly telegram_prefs?: readonly TelegramPrefsRow[] | undefined
    readonly telegram_mutes_today?: readonly TelegramMute[] | undefined
  },
  accountIds: ReadonlySet<string>,
  cardIds: ReadonlySet<string>,
  alertIds: ReadonlySet<string>,
): Issue[] {
  const issues: Issue[] = []
  const seen = new Set<string>()
  const once = (key: string, path: (string | number)[], what: string): void => {
    if (seen.has(key)) issues.push({ path, message: `${what} is in this backup twice — this backup is damaged` })
    seen.add(key)
  }
  const missing = (path: (string | number)[], what: string): void => { issues.push({ path, message: `${what}, which is not in this backup` }) }

  ;(backup.reminders ?? []).forEach((reminder, index) => {
    once(`reminder/${reminder.id}`, ['reminders', index, 'id'], `reminder ${reminder.id}`)
    // A waiting-list task's reminder (0047) is judged with the task, by `backup-wait-tasks.ts`.
    if (reminder.card_id === null) return
    if (reminder.status !== 'done') once(`open-reminder/${reminder.card_id}`, ['reminders', index, 'card_id'], `an open reminder of card ${reminder.card_id}`)
    if (!cardIds.has(reminder.card_id)) missing(['reminders', index, 'card_id'], `reminder ${reminder.id} belongs to card ${reminder.card_id}`)
  })
  const sent = new Set((backup.telegram_sends ?? []).map((send) => send.alert_id))
  ;(backup.telegram_skips ?? []).forEach((skip, index) => {
    once(`skip/${skip.alert_id}`, ['telegram_skips', index], `the Telegram skip of alert ${skip.alert_id}`)
    if (!alertIds.has(skip.alert_id)) missing(['telegram_skips', index, 'alert_id'], `a Telegram skip belongs to alert ${skip.alert_id}`)
    if (sent.has(skip.alert_id)) issues.push({ path: ['telegram_skips', index, 'alert_id'], message: `alert ${skip.alert_id} was both sent to Telegram and skipped — this backup is damaged` })
  })
  if ((backup.telegram_prefs ?? []).length > 1) issues.push({ path: ['telegram_prefs'], message: 'Telegram’s settings are in this backup twice — this backup is damaged' })
  ;(backup.telegram_mutes_today ?? []).forEach((mute, index) => {
    once(`mute/${mute.account_id}/${mute.broker_day}/${mute.rule}/${mute.subject}`, ['telegram_mutes_today', index], `the mute of ${mute.rule} on ${mute.broker_day}`)
    if (!accountIds.has(mute.account_id)) missing(['telegram_mutes_today', index, 'account_id'], `a mute belongs to account ${mute.account_id}`)
  })
  return issues
}
