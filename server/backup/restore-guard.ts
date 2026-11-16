import type { Backup } from '../../shared/schemas/backup.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { voidsOf } from '../db/alert-voids-0072.ts'
import { basisZeroOf } from '../db/basis-zero.ts'
import type { Db } from '../db/connection.ts'
import { putBackAlert, putBackAlertVoid } from '../repository/alert-events.ts'
import { putBackPush } from '../repository/alert-pushes.ts'
import { putBackDeletedTicket } from '../repository/deleted-tickets.ts'
import { putBackGuardSettings } from '../repository/guard-settings.ts'
import { putBackNewsIgnore } from '../repository/news-ignores.ts'
import { putBackPriceAlert } from '../repository/price-alerts.ts'
import { putBackLeg, putBackLockDay } from '../repository/pyramid-facts.ts'
import { putBackReminder } from '../repository/reminders.ts'
import { clearTelegramPrefs, putBackTelegramPrefs } from '../repository/telegram-prefs.ts'
import { putBackTelegramSend } from '../repository/telegram-sends.ts'
import { putBackTelegramMute, putBackTelegramSkip } from '../repository/telegram-skips.ts'

/**
 * **The live guard's rows, put back by a restore** (0018 onward) — moved out of `restore.ts` whole when 5L-D's three
 * tables (0032) would have taken that file past the ~250-line rule.
 *
 * The file's own only, as the cards are: every one of these went with its account a moment ago. After the cards,
 * because a price alert may name the card it was set from, and each child after its parent — a push and a Telegram
 * send after their alert. A file from before 0032 holds none of the three new lists, and the journal is replaced as
 * that file was (D-541's rule, D-552).
 */
export function putBackGuardRows(db: Db, journal: Backup, now: Date): void {
  // A backup from before 0050 still holds the rows measured on a basis of 0: put back no more than 0050 left (D-830).
  const voided = basisZeroOf(journal)
  const kept = <Row extends { readonly alert_id: string }>(rows: readonly Row[] | undefined): Row[] => (rows ?? []).filter((row) => !voided.alertIds.has(row.alert_id))
  for (const row of journal.account_guard_settings ?? []) putBackGuardSettings(db, row)
  for (const alert of journal.alert_events ?? []) if (!voided.alertIds.has(alert.id)) putBackAlert(db, alert)
  putBackVoids(db, journal, nowIsoWithOffset(now))
  for (const push of kept(journal.alert_pushes)) putBackPush(db, push)
  // A send still pending when the backup was taken is put back as failed: restored, it would go out now, days late.
  for (const send of kept(journal.telegram_sends)) {
    putBackTelegramSend(db, send.state === 'pending' ? { ...send, state: 'failed', attempts: 2, next_at: null, error: 'restored from a backup before it was sent' } : send)
  }
  for (const leg of journal.pyramid_legs ?? []) if (!voided.leg(leg)) putBackLeg(db, leg)
  for (const day of journal.profit_lock_days ?? []) putBackLockDay(db, day)
  for (const row of journal.deleted_card_tickets ?? []) putBackDeletedTicket(db, row)
  for (const alert of journal.price_alerts ?? []) putBackPriceAlert(db, alert)
  for (const row of journal.news_ignores ?? []) putBackNewsIgnore(db, row)
  putBackHygieneRows(db, journal, voided.alertIds)
}

/**
 * **The voids, after their alerts** (0072, D-1008): the file's own, and 0072's again — a backup from before 0072 still
 * holds the rows of 2026-11-16 measured on 4.92 with no void, and a restore must not bring the false breach back. The
 * void a row already has stands (`putBackAlertVoid`'s `ON CONFLICT`); a re-void is stamped with the restore's moment.
 */
function putBackVoids(db: Db, journal: Backup, at: string): void {
  for (const row of journal.alert_voids ?? []) putBackAlertVoid(db, row)
  const login = new Map(journal.accounts.map((account) => [account.id, account.mt5_account_number]))
  for (const planned of voidsOf(journal.alert_events ?? [], (accountId) => login.get(accountId) ?? null)) putBackAlertVoid(db, { ...planned, voided_at: at })
}

/**
 * **0035's rows** (FIELD-1C): a skip after its alert, a mute after its account, a reminder after its card — all went with
 * their accounts a moment ago. A reminder's Telegram send still pending is put back as «ارسال نشد», as an alert's is:
 * restored, it would go out now, late. A reminder whose time passed rings once, late, on the next tick — it is his, and
 * nothing he set is dropped. His Telegram settings are replaced only by a file that holds them (D-584).
 */
function putBackHygieneRows(db: Db, journal: Backup, voided: ReadonlySet<string>): void {
  for (const skip of journal.telegram_skips ?? []) if (!voided.has(skip.alert_id)) putBackTelegramSkip(db, skip)
  for (const mute of journal.telegram_mutes_today ?? []) putBackTelegramMute(db, mute)
  for (const reminder of journal.reminders ?? []) {
    putBackReminder(db, reminder.telegram_state === 'pending' ? { ...reminder, telegram_state: 'failed', telegram_next_at: null } : reminder)
  }
  if (journal.telegram_prefs === undefined) return
  clearTelegramPrefs(db)
  for (const row of journal.telegram_prefs) putBackTelegramPrefs(db, row)
}
