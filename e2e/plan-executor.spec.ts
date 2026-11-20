import { expect, test, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { openSettings, saveSettings, toastOf, unfoldAll } from './helpers.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **EXEC-1 on screen** (D-695…). The rules are the shared code's and the server's, held by their tests (S1–S9, the
 * protocol, the ledger, the lapse rule); this spec holds the screen. This run has no guard and no EA, so every
 * send is refused — exactly what the screen must then say. Its request folder is the shard's own (`HAMRAH_EXEC_FOLDER`),
 * never his MetaTrader folder (rule 18).
 *
 * - With the account's switch OFF a plan offers no «Send to MetaTrader»; ON, it does, and the dialog lists S1–S9 with
 *   the guard's and the EA's rows ✖, «Send» disabled, and the plan still saved — and his cancel conditions (UX-10C):
 *   the time's box and row, the price's box, how the time is kept, a price it cannot read as its box's own error.
 * - Settings → «Account»: the switch, the minutes a plan never sent stays open (UX-11 item 14, which retired the morning
 *   sweep and its dialog, D-1030), and the token — its last four only, once saved.
 *
 * Red-proofs, each against this file alone: the button drawn with the switch off; «Send» enabled over a ✖.
 */
// English, with the harness's pins.
test.use({ storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }, ...HARNESS_PINS] }] } })

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const PLAN = { kind: 'PLAN', timeframe: 'M5', body: 'buy the pullback', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5 } as const

async function switchOn(page: Page, accountId: string): Promise<void> {
  const response = await page.request.put(`/api/live/accounts/${accountId}/exec-rules`, { data: { executor_enabled: 1, plan_lapse_minutes: 60 } })
  expect(response.status()).toBe(200)
}

test('a plan offers «Send to MetaTrader» only while the switch is on, and the dialog refuses with every ✖ named', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Executor (${testInfo.project.name})`, NO_RULES)
  const plan = await postCard(page, { account_id: accountId, day: today, occurred_at: `${today}T10:28:00+03:30`, ...PLAN })
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  const card = page.locator(`[data-card-id="${plan.id}"]`)
  await expect(card.locator('[data-plan-closure-control]')).toBeVisible() // the offer row is drawn — its send is not
  await expect(card.locator('[data-executor-send]')).toHaveCount(0)
  // UX-11 item 7 (D-1035): with nothing to send, «Record the trade» stays the card's primary (his plan-mode answer).
  await expect(card.locator('[data-record-place="primary"]')).toHaveCount(1)
  await expect(card.locator('[data-plan-offer] [data-record-place]')).toHaveCount(0)

  await switchOn(page, accountId)
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  // The send is the primary now — «MetaTrader» beside a rocket, named in full — and the manual record the body's lesser place.
  await expect(card.getByRole('button', { name: 'Send to MetaTrader' })).toHaveText('MetaTrader')
  await expect(card.locator('[data-plan-offer] [data-record-place="offer"]')).toHaveCount(1)
  await expect(card.locator('[data-record-place="primary"]')).toHaveCount(0)
  await card.locator('[data-executor-send]').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('[data-send-gate]')).toHaveCount(9)
  await expect(dialog.locator('[data-send-gate="S1"]')).toHaveText('✓ The plan is complete')
  await expect(dialog.locator('[data-send-gate="S8"]')).toHaveText('✖ The guard is not reading this account')
  await expect(dialog.locator('[data-send-gate="S9"]')).toHaveText('✖ This account has no MetaTrader login')
  await expect(dialog.locator('[data-executor-blocked]')).toHaveText('Nothing is sent while a row is ✖ — the plan stays saved.')
  await expect(dialog.locator('[data-executor-confirm]')).toBeDisabled()
  await expect(dialog.locator('[data-executor-preview]')).toContainText('4150.00')

  // UX-10C: his cancel conditions — the time always (untouched: today's rule), a Bid level offered on his journal. With
  // no guard reading the day the broker's clock is not known, so the time row is ✖ as well; how it is kept is not known.
  const conditions = dialog.locator('[data-executor-conditions]')
  await expect(conditions.locator('[data-executor-minutes]')).toBeVisible()
  await expect(conditions.locator('[data-executor-cancel-price]')).toBeVisible()
  await expect(conditions.locator('[data-send-condition="time"]')).toHaveText('✖ The broker’s clock is not known')
  await expect(conditions.locator('[data-send-condition="kind"]')).toHaveText('How the time is kept is not known — HamrahExecutor 1.02 says it')
  await conditions.locator('[data-executor-cancel-price]').fill('4160.505')
  await expect(conditions.getByRole('alert')).toHaveText('A price above zero, with at most 2 decimals')

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(card.locator('[data-executor-status]')).toHaveCount(0)
})

test('Settings → «Account» saves the switch and the lapse minutes; «Connections» shows the token masked, its eye and its copy', async ({ page, context }, testInfo) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const accountId = await accountByApi(page, `Exec settings (${testInfo.project.name})`, NO_RULES)
  // UX-6B (D-820): the switch and the lapse minutes (UX-11 item 14) are the account's rules, in «حساب», saved by its one «ذخیره».
  await openSettings(page, 'account', accountId)
  const rules = page.locator('[data-exec-rules]')
  await rules.locator('[data-exec-rule="executor_enabled"]').check()
  const minutes = rules.locator('[data-exec-rule="plan_lapse_minutes"]')
  await expect(minutes).toHaveValue('60')
  await minutes.fill('10')
  await expect(rules.getByRole('alert')).toHaveText('A whole number from 15 to 720')
  await minutes.fill('90')
  await saveSettings(page, 'account')
  const saved = await (await page.request.get(`/api/live/accounts/${accountId}/guard-settings`)).json() as Record<string, unknown>
  expect(saved).toMatchObject({ executor_enabled: 1, plan_lapse_minutes: 90 })

  // The EA's heartbeat and the token are a connection, in «اتصال‌ها», with the token's own show-once save.
  await openSettings(page, 'connections', accountId)
  const form = page.locator('[data-executor-token]')
  await expect(form.locator('[data-exec-heartbeat="none"]')).toHaveText('The executor is not running in MetaTrader')
  // The token is one file for the shard's journal: set by the other project's run, it shows masked — «New token» opens the box.
  const replace = form.locator('[data-secret-replace]')
  if (await replace.count() > 0) await replace.click()
  await form.locator('[data-exec-token]').fill('short')
  await form.locator('[data-exec-token-save]').click()
  await expect(form.getByRole('alert')).toContainText('The token was not saved')
  await form.locator('[data-exec-token]').fill('e2e-token-0123456789wxyz')
  await form.locator('[data-exec-token-save]').click()
  await expect(toastOf(page, 'executor-token')).toHaveCount(1)
  await expect(toastOf(page, 'executor-token')).toContainText('The token is saved.')
  // UX-7 item 1 (D-846): set, the box is gone — the token masked, its last four, an eye and a copy that read it on his press.
  const value = form.locator('[data-secret-value="executor"]')
  await expect(form.locator('[data-exec-token]')).toHaveCount(0)
  await expect(value).toHaveValue('••••••••wxyz')
  await form.locator('[data-secret-eye]').click()
  await expect(value).toHaveValue('e2e-token-0123456789wxyz')
  await form.locator('[data-secret-eye]').click()
  await expect(value).toHaveValue('••••••••wxyz')
  await form.locator('[data-secret-copy]').click()
  await expect(toastOf(page, 'secret-copy-executor').locator('[data-toast-text]')).toHaveText('Copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('e2e-token-0123456789wxyz')
  // «New token»: the box again, saved once as before, and masked again after.
  await replace.click()
  await form.locator('[data-exec-token]').fill('e2e-token-9876543210abcd')
  await form.locator('[data-exec-token-save]').click()
  await expect(value).toHaveValue('••••••••abcd')
})

/**
 * **«لغو ساختاری» from the plan to the send** (PLAN-CANCEL-1A, his rulings of 2026-11-20): written on the plan, it is one
 * quiet line among the card's figures, the closed box names it, and «MetaTrader» opens with the plan's own «ساعت انقضا» and
 * level in the dialog's two boxes, each «From the plan» — his to change there, the plan's own fields never rewritten.
 */
test('a plan’s structural cancel and expiry: on the card, and in the send dialog’s boxes, from the plan', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Structural cancel (${testInfo.project.name})`, NO_RULES)
  const plan = await postCard(page, {
    account_id: accountId, day: today, occurred_at: `${today}T10:28:00+03:30`, ...PLAN,
    structural_cancel_price_scaled: 416_000, structural_cancel_reason: 'no pullback, no plan', plan_expiry_broker_minute: 13 * 60,
  })
  await switchOn(page, accountId)
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  const card = page.locator(`[data-card-id="${plan.id}"]`)
  await expect(card.locator('[data-plan-cancel-line]')).toContainText('Structural cancel: touch 4160.00 · until 13:00 broker time')
  await expect(card.locator('[data-plan-cancel-line]')).toContainText('no pullback, no plan')

  await card.locator('[data-executor-send]').click()
  const conditions = page.getByRole('dialog').locator('[data-executor-conditions]')
  await expect(conditions.locator('[data-executor-until]')).toHaveValue('13:00')
  await expect(conditions.locator('[data-executor-cancel-price]')).toHaveValue('4160.00')
  await expect(conditions).toContainText('From the plan')
  await conditions.locator('[data-executor-cancel-price]').fill('4161.00')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  const day = await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json() as { cards: { id: string; structural_cancel_price_scaled: number | null }[] }
  expect(day.cards.find((one) => one.id === plan.id)?.structural_cancel_price_scaled).toBe(416_000)
})
