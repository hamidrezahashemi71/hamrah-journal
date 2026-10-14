import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { putBackAlert } from '../repository/alert-events.ts'
import { putBackPush } from '../repository/alert-pushes.ts'
import { putBackDeletedTicket } from '../repository/deleted-tickets.ts'
import { putBackGuardSettings } from '../repository/guard-settings.ts'
import { putBackNewsIgnore } from '../repository/news-ignores.ts'
import { putBackPriceAlert } from '../repository/price-alerts.ts'
import { putBackLeg, putBackLockDay } from '../repository/pyramid-facts.ts'
import { putBackTelegramSend } from '../repository/telegram-sends.ts'

/**
 * **The live guard's rows, put back by a restore** (0018 onward) — moved out of `restore.ts` whole when 5L-D's three
 * tables (0032) would have taken that file past the ~250-line rule.
 *
 * The file's own only, as the cards are: every one of these went with its account a moment ago. After the cards,
 * because a price alert may name the card it was set from, and each child after its parent — a push and a Telegram
 * send after their alert. A file from before 0032 holds none of the three new lists, and the journal is replaced as
 * that file was (D-541's rule, D-552).
 */
export function putBackGuardRows(db: Db, journal: Backup): void {
  for (const row of journal.account_guard_settings ?? []) putBackGuardSettings(db, row)
  for (const alert of journal.alert_events ?? []) putBackAlert(db, alert)
  for (const push of journal.alert_pushes ?? []) putBackPush(db, push)
  // A send still pending when the backup was taken is put back as failed: restored, it would go out now, days late.
  for (const send of journal.telegram_sends ?? []) {
    putBackTelegramSend(db, send.state === 'pending' ? { ...send, state: 'failed', attempts: 2, next_at: null, error: 'restored from a backup before it was sent' } : send)
  }
  for (const leg of journal.pyramid_legs ?? []) putBackLeg(db, leg)
  for (const day of journal.profit_lock_days ?? []) putBackLockDay(db, day)
  for (const row of journal.deleted_card_tickets ?? []) putBackDeletedTicket(db, row)
  for (const alert of journal.price_alerts ?? []) putBackPriceAlert(db, alert)
  for (const row of journal.news_ignores ?? []) putBackNewsIgnore(db, row)
}
