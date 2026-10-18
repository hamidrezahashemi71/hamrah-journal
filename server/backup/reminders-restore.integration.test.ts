import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordAlert } from '../repository/alert-events.ts'
import { createCard } from '../repository/cards.ts'
import { getTelegramPrefs, saveTelegramPrefs } from '../repository/telegram-prefs.ts'
import { openTelegramSend } from '../repository/telegram-sends.ts'
import { listAllTelegramMutes, listAllTelegramSkips, muteToday, recordTelegramSkip } from '../repository/telegram-skips.ts'
import { listAllReminders, setReminderOfCard, writeReminder } from '../repository/reminders.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAppLanguageStore } from '../live/app-language.ts'
import { createTelegramStore } from '../live/telegram.ts'
import { createReminderPass } from '../reminders/pass.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0035 across a backup and a restore** (FIELD-1C, D-584…D-587): reminders cascade with their cards, skips with their
 * alerts, mutes with their accounts — a backup that left them out would lose every one at the first restore. His
 * Telegram settings are replaced only by a file that holds them. A reminder's send still pending comes back «ارسال نشد»;
 * a reminder whose time passed comes back pending and rings once, late. The token is in none of it.
 */
const TOKEN = '123456789:AAHsecretSECRETsecretSECRETsecret_xyZ9'
const NOW = new Date(2026, 9, 18, 12, 0)
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

function journal() {
  const account = createAccount(temp.db, makeAccount())
  const note = createCard(temp.db, makeCard(account.id, { kind: 'NOTE', timeframe: null, body: 'Check the NFP plan' }), { by: 'owner' })
  const due = nowIsoWithOffset(new Date(2026, 9, 18, 11, 0))
  const reminder = setReminderOfCard(temp.db, note.id, { due_at: due, repeat: 'none', channels: { browser: true, telegram: true } }, INSTANT, () => testId('rem'))
  const alert: AlertEvent = {
    id: testId('alert'), account_id: account.id, rule: 'R13a', level: 2, subject: '', step: 1, broker_day: '2026-10-18',
    broker_time: '2026-10-18T11:00:00', day: '2026-10-18', occurred_at: INSTANT, measured: { lock_level_minor: 100_000 },
  }
  recordAlert(temp.db, alert)
  recordTelegramSkip(temp.db, alert.id, 'repeat', INSTANT)
  muteToday(temp.db, alert, INSTANT)
  saveTelegramPrefs(temp.db, { muted_rules: ['R13a', 'R18'], repeat_minutes: 45 }, INSTANT)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, note, reminder, alert, backUp, restore }
}

describe('0035 across a restore', () => {
  it('is carried by a backup — and the bot token is in no part of it', () => {
    const { reminder, alert } = journal()
    const backup = exportJournal(temp.db, NOW)
    expect(backup.reminders).toEqual([reminder])
    expect(backup.telegram_skips).toEqual([{ alert_id: alert.id, reason: 'repeat', skipped_at: INSTANT }])
    expect(backup.telegram_prefs).toEqual([{ id: 1, muted_rules: ['R13a', 'R18'], repeat_minutes: 45, updated_at: INSTANT }])
    expect(backup.telegram_mutes_today).toHaveLength(1)
    expect(JSON.stringify(backup)).not.toContain(TOKEN)
  })

  it('comes back exactly: changes made after the backup are gone', () => {
    const { note, reminder, backUp, restore } = journal()
    const { name } = backUp()
    writeReminder(temp.db, { ...reminder, status: 'done' }, 'pending')
    saveTelegramPrefs(temp.db, { muted_rules: [], repeat_minutes: 5 }, INSTANT)
    restore(name)
    expect(listAllReminders(temp.db)).toEqual([reminder])
    expect(listAllReminders(temp.db)[0]?.card_id).toBe(note.id)
    expect(getTelegramPrefs(temp.db)).toMatchObject({ muted_rules: ['R13a', 'R18'], repeat_minutes: 45 })
    expect(listAllTelegramSkips(temp.db)).toHaveLength(1)
    expect(listAllTelegramMutes(temp.db)).toHaveLength(1)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('puts a reminder whose Telegram send was still out back as «ارسال نشد», and one past its time rings once, late', async () => {
    const { reminder, backUp, restore } = journal()
    writeReminder(temp.db, { ...reminder, status: 'fired', fired_at: INSTANT, telegram_state: 'pending', telegram_attempts: 1, telegram_next_at: INSTANT }, 'pending')
    const { name: sending } = backUp()
    restore(sending)
    expect(listAllReminders(temp.db)[0]).toMatchObject({ status: 'fired', telegram_state: 'failed', telegram_next_at: null })

    // A file holding it still pending, its time two hours gone: back, it rings once on the next tick, marked late.
    writeReminder(temp.db, { ...reminder, updated_at: INSTANT }, 'fired')
    const { name: waiting } = backUp()
    restore(waiting)
    const store = createTelegramStore(path.join(temp.dataRoot, 'secrets'))
    store.write({ token: TOKEN, chat_id: '987654321', proxy_url: null, levels: [2, 3], language: 'en' })
    const send = vi.fn(() => Promise.resolve({ ok: true as const }))
    const pass = createReminderPass({ db: temp.db, store, send, appLanguage: createAppLanguageStore(temp.dataRoot), origin: 'http://127.0.0.1:8787', now: () => NOW })
    pass.tick(NOW)
    pass.tick(new Date(NOW.getTime() + 5_000))
    await new Promise((resolve) => { setImmediate(resolve) })
    expect(listAllReminders(temp.db)[0]).toMatchObject({ status: 'fired', late: true, telegram_state: 'sent' })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('restores a file from before 0035 with none of them — and leaves his Telegram settings standing', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { reminders, telegram_skips, telegram_prefs, telegram_mutes_today, ...before0035 } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    expect([reminders, telegram_skips, telegram_prefs, telegram_mutes_today].map((list) => (list as unknown[]).length)).toEqual([1, 1, 1, 1])
    expect(BackupSchema.safeParse(before0035).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0035))
    saveTelegramPrefs(temp.db, { muted_rules: ['R1'], repeat_minutes: 10 }, INSTANT)
    restore(stored.name)
    expect(listAllReminders(temp.db)).toEqual([])
    expect(listAllTelegramSkips(temp.db)).toEqual([])
    expect(getTelegramPrefs(temp.db)).toMatchObject({ muted_rules: ['R1'], repeat_minutes: 10 })
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('refuses a file with a reminder of a missing card, two open on one card, a skip beside a send, or two prefs rows', () => {
    const { alert } = journal()
    const backup = exportJournal(temp.db, NOW)
    const [reminder] = backup.reminders ?? []
    const [prefs] = backup.telegram_prefs ?? []
    if (reminder === undefined || prefs === undefined) throw new Error('the journal above holds one of each')
    expect(BackupSchema.safeParse(backup).success).toBe(true)
    expect(BackupSchema.safeParse({ ...backup, reminders: [{ ...reminder, card_id: testId('ghost') }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, reminders: [reminder, { ...reminder, id: testId('rem') }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, reminders: [reminder, { ...reminder, id: testId('rem'), status: 'done' }] }).success).toBe(true)
    // An alert both sent and skipped: the journal itself refuses to back it up, as a file holding it is refused.
    openTelegramSend(temp.db, alert.id, INSTANT)
    expect(() => exportJournal(temp.db, NOW)).toThrow(/both sent to Telegram and skipped/)
    expect(BackupSchema.safeParse({ ...backup, telegram_prefs: [prefs, prefs] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, telegram_skips: [{ alert_id: testId('ghost'), reason: 'muted', skipped_at: INSTANT }] }).success).toBe(false)
  })
})
