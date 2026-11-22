import { expect, test, type Page } from '@playwright/test'

import { dataPathsOf } from '../server/db/paths.ts'
import { openDb } from '../server/db/connection.ts'
import { addShadowOutcome } from '../server/repository/signal-shadow-outcomes.ts'
import { addSignal } from '../server/repository/signals.ts'
import { brokerDayOfUnix } from '../shared/broker-day.ts'
import type { BarsRangeAnswer } from '../shared/schemas/bars-range.ts'
import type { Signal } from '../shared/schemas/signal.ts'
import { localDay } from '../shared/time.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import COMMON_EN from '../client/design/locale/en.ts'
import { dialogClosed, discardPrompt, toastOf } from './helpers.ts'
import { patchAccount, todayAndYesterday } from './journal-api.ts'
import { shardJournalRoot } from './seed-definitions.ts'

/**
 * **The shadow signals' history, as he reaches it** (SIG-HIST-1, D-1073 … D-1077): a past day's box folded each time it
 * opens, its summary on top, one line per signal whose press opens its levels; «آمار»'s section saying the range and its
 * CSV answering in a test run (where no folder dialog opens, D-899); and «ساخت پلن» on a fresh signal saying in the plan
 * what the bars have reached since — and, when they cannot be read, a passing line and the plan all the same.
 *
 * Signals are machine-written (no route makes one), so they are put into this shard's own journal as the passes would
 * (`sim.spec.ts`'s way), the outcome row the daily pass's. The column is drawn only at a wide window (D-625).
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const WIDE = { width: 1400, height: 900 }
/** The machine's own offset, so a signal's broker day is the page's day whatever the hour (Tehran: +03:30). */
const OFFSET = -new Date().getTimezoneOffset()

function signalAt(accountId: string, brokerUnix: number): Signal {
  const day = brokerDayOfUnix(brokerUnix)
  return {
    id: crypto.randomUUID(), account_id: accountId, symbol: 'XAUUSD', signal_time: brokerUnix, broker_day: day, side: 'LONG',
    e1_scaled: 400_065, sl_scaled: 399_847, tp_scaled: 400_502, atr_scaled: 150, price_scale: 100, broker_offset_minutes: OFFSET,
    context_in_force: 'RANGE', news_blocked: 0, status: 'SHADOW', detected_at: new Date().toISOString(),
  }
}

function seed(signals: readonly Signal[], judged: Signal | null): void {
  const db = openDb(dataPathsOf(shardJournalRoot()).dbFile)
  try {
    for (const signal of signals) addSignal(db, signal)
    if (judged !== null) {
      addShadowOutcome(db, {
        signal_id: judged.id, account_id: judged.account_id, price_scale: 100, day_rule: 'BUSY', bt_outcome: 'TARGET', bt_fill_time: judged.signal_time + 120,
        bt_fill_scaled: judged.e1_scaled, bt_exit_time: judged.signal_time + 300, bt_exit_scaled: judged.tp_scaled, bt_leg2_time: null, lots_hundredths: 45,
        lots2_hundredths: 0, bt_net_minor: 22_044, bt_r_hundredths: 220, start_balance_minor: 1_000_000, computed_at: new Date().toISOString(),
      })
    }
  } finally {
    db.close()
  }
}

const brokerMinuteOf = (day: string, hhmm: string): number => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5))) / 1000
const box = (page: Page) => page.locator('[data-signals-box]')

test('a past day: folded each time, the summary on top, a line per signal, its levels on a press; «آمار» says the range', async ({ page }, info) => {
  await page.setViewportSize(WIDE)
  const { yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, `Signals — history ${info.project.name}`, NO_RULES)
  await patchAccount(page, accountId, { opened_on: yesterday })
  const judged = signalAt(accountId, brokerMinuteOf(yesterday, '10:40'))
  const later = signalAt(accountId, brokerMinuteOf(yesterday, '12:05'))
  seed([judged, later], judged)

  await openDayOf(page, accountId, yesterday)
  await expect(box(page)).toHaveAttribute('data-signals-box', 'folded')
  await box(page).getByRole('button', { name: 'Signals' }).click()
  await expect(box(page)).toHaveAttribute('data-signals-box', 'open')
  await expect(box(page).getByRole('heading', { name: 'This day’s signals (shadow)' })).toBeVisible()
  await expect(box(page).locator('[data-signals-summary]')).toHaveText('2 signals · 1 target · 1 not judged')
  // Newest first: 12:05 has no row yet, 10:40 its outcome and R, the rule's day apart.
  await expect(box(page).locator('li').nth(0)).toHaveAttribute('data-signal-verdict', 'NOT_JUDGED')
  const row = box(page).locator('li').nth(1)
  await expect(row.locator('[data-signal-outcome]')).toHaveText('Target +2.20R')
  await expect(row.locator('[data-signal-day-rule]')).toHaveText('Busy')
  await expect(row.locator('[data-signal-detail]')).toBeHidden()
  await row.locator('[data-signal-press]').click()
  await expect(row.locator('[data-signal-press]')).toHaveAttribute('aria-expanded', 'true')
  await expect(row.locator('[data-signal-detail]')).toContainText('E1 4000.65 · SL 3998.47 · TP 4005.02')

  // Folded again on the next visit: a past day's fold is never remembered.
  await page.reload()
  await expect(box(page)).toHaveAttribute('data-signals-box', 'folded')

  await page.goto(`/#/stats?account=${accountId}`)
  const section = page.locator('[data-stats-section="shadow-signals"]')
  await expect(section.locator('[data-shadow-signals-summary]')).toHaveText('2 signals · 1 target · 1 not judged')
  // The table (D-1078): by structure, then all; a filter that leaves nothing says so.
  await expect(section.locator('[data-shadow-group]')).toHaveCount(2)
  await expect(section.locator('[data-shadow-group="ALL"] [data-cell="TARGET"]')).toHaveText('1')
  await section.locator('[data-chips="shadow-action"]').getByRole('button', { name: 'Taken', exact: true }).click()
  await expect(section.locator('[data-shadow-table-empty]')).toBeVisible()
  await section.locator('[data-shadow-csv]').click()
  await expect(section.locator('[data-shadow-csv-answer]')).toHaveText('No folder chosen — nothing was written.')
})

test('«ساخت پلن» says in the plan what the bars have reached since the signal — and opens the plan when they cannot be read', async ({ page }, info) => {
  await page.setViewportSize(WIDE)
  const today = localDay()
  const accountId = await accountByApi(page, `Signals — reached ${info.project.name}`, NO_RULES)
  const nowBroker = Math.floor(Date.now() / 1000) + OFFSET * 60
  const fresh = signalAt(accountId, Math.max(brokerMinuteOf(today, '00:00'), nowBroker - (nowBroker % 60) - 20 * 60))
  seed([fresh], null)
  let answer: BarsRangeAnswer = { state: 'present', price_scale: 100, low_scaled: 399_800, high_scaled: 400_300, bars: 20 }
  await page.route(/\/api\/terminal\/range\/XAUUSD\?/, (route) => route.fulfill({ json: answer }))

  await openDayOf(page, accountId, today)
  if (await box(page).getAttribute('data-signals-box') === 'folded') await box(page).getByRole('button', { name: 'Signals' }).click()
  await box(page).locator('[data-signal-plan]').click()
  const notes = page.getByRole('dialog').getByLabel('Notes', { exact: true })
  await expect(notes).toHaveValue(/^From the shadow signal of \d\d:\d\d .*\nBy \d\d:\d\d the price had already reached E1 · SL$/)
  await page.keyboard.press('Escape')
  // A seeded form may hold edits by then: its own question answers «close» (D-574) — the plan is never saved here.
  if (await discardPrompt(page).isVisible()) await discardPrompt(page).getByRole('button', { name: COMMON_EN.discard.close }).click()
  await dialogClosed(page)

  answer = { state: 'absent', reason: 'connector' }
  await box(page).locator('[data-signal-plan]').click()
  await expect(notes).toHaveValue(/^From the shadow signal of [^\n]*$/)
  await expect(toastOf(page, 'signal-price')).toContainText('The price since the signal was not read — the plan opened without that line.')
})
