import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { PriceAlert } from '../../shared/schemas/price-alert.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordAlert } from '../repository/alert-events.ts'
import { createCard } from '../repository/cards.ts'
import { ignoreNews, listAllNewsIgnores } from '../repository/news-ignores.ts'
import { createPriceAlert, deletePriceAlert, expirePriceAlert, getPriceAlert, listAllPriceAlerts, markPriceAlertFired, rearmPriceAlert } from '../repository/price-alerts.ts'
import { listAllTelegramSends, openTelegramSend } from '../repository/telegram-sends.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0032's three tables across a backup and a restore** (5L-D, D-552). Each cascades with its account, so a backup that
 * left one out would lose it at the first restore: his price alerts, the releases he set aside, what reached Telegram.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-27T10:00:00+03:30')

function journal() {
  const account = createAccount(temp.db, makeAccount())
  const card = makeCard(account.id)
  createCard(temp.db, card, { by: 'owner' })
  const price: PriceAlert = {
    id: testId('price'), account_id: account.id, symbol: 'XAUUSD', price_scaled: 335_840, price_scale: 100, direction: 'either', approach: null,
    note: 'سقف دیروز', card_id: card.id, multi_day: 1, state: 'armed', armed_count: 1, armed_broker_day: '2026-10-14', fired_at: null, fired_quote_scaled: null,
    created_at: INSTANT,
  }
  createPriceAlert(temp.db, price)
  const ignored = { account_id: account.id, value_id: '1001', broker_day: '2026-10-14', created_at: INSTANT }
  ignoreNews(temp.db, ignored)
  const alertId = testId('alert')
  recordAlert(temp.db, {
    id: alertId, account_id: account.id, rule: 'R22', level: 2, subject: 'NEWS:1001', step: 15, broker_day: '2026-10-14',
    broker_time: '2026-10-14T15:15:00', day: '2026-10-14', occurred_at: INSTANT, measured: { currency: 'USD', event: 'Nonfarm Payrolls', at_broker_unix: 1 },
  })
  openTelegramSend(temp.db, alertId, INSTANT)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, price, ignored, backUp, restore }
}

describe('0032 across a restore', () => {
  it('is carried by a backup', () => {
    const { price, ignored } = journal()
    const backup = exportJournal(temp.db, NOW)
    expect(backup.price_alerts).toEqual([price])
    expect(backup.news_ignores).toEqual([ignored])
    expect(backup.telegram_sends?.map((send) => send.state)).toEqual(['pending'])
  })

  it('comes back exactly: what changed after the backup is gone, what was in it is there', () => {
    const { account, price, ignored, backUp, restore } = journal()
    const [send] = listAllTelegramSends(temp.db)
    const { name } = backUp()
    markPriceAlertFired(temp.db, price.id, INSTANT, 335_900) // an either alert with no side cannot fire, so this leaves it
    deletePriceAlert(temp.db, account.id, price.id)
    ignoreNews(temp.db, { ...ignored, value_id: '1002' })

    restore(name)

    expect(listAllPriceAlerts(temp.db)).toEqual([price])
    expect(listAllNewsIgnores(temp.db)).toEqual([ignored])
    // Pending when it was backed up: restored as failed, never sent days late (`data-integrity-reviewer`).
    expect(listAllTelegramSends(temp.db)).toEqual([{ ...send, state: 'failed', attempts: 2, next_at: null, error: 'restored from a backup before it was sent' }])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  /** FIELD-1A (D-575, `data-integrity-reviewer`): an alert he ended comes back ended, not armed. */
  it('brings an expired alert back expired', () => {
    const { account, price, backUp, restore } = journal()
    expect(expirePriceAlert(temp.db, account.id, price.id)).toBe(1)
    const expired = getPriceAlert(temp.db, price.id)
    const { name } = backUp()
    rearmPriceAlert(temp.db, price.id, '2026-10-15', null)

    restore(name)

    expect(expired).toMatchObject({ state: 'expired', fired_at: null })
    expect(listAllPriceAlerts(temp.db)).toEqual([expired])
  })

  /** A backup from before 0032 holds none of the three, and the journal is replaced as that file was (D-541's rule). */
  it('is replaced by a backup from before 0032 — and kept in the pre-restore snapshot', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { price_alerts, news_ignores, telegram_sends, ...before0032 } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    expect([price_alerts, news_ignores, telegram_sends].map((rows) => (rows as unknown[]).length)).toEqual([1, 1, 1])
    expect(BackupSchema.safeParse(before0032).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0032))

    restore(stored.name)

    expect([listAllPriceAlerts(temp.db), listAllNewsIgnores(temp.db), listAllTelegramSends(temp.db)]).toEqual([[], [], []])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('refuses a file whose price alert names a card it does not hold, or whose Telegram send names no alert in it', () => {
    journal()
    const backup = exportJournal(temp.db, NOW)
    const [alert] = backup.price_alerts ?? []
    const [send] = backup.telegram_sends ?? []
    if (alert === undefined || send === undefined) throw new Error('the journal above holds one of each')
    expect(BackupSchema.safeParse({ ...backup, price_alerts: [{ ...alert, card_id: testId('ghost') }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, telegram_sends: [{ ...send, alert_id: testId('ghost') }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, price_alerts: [alert, alert] }).success).toBe(false)
  })
})
