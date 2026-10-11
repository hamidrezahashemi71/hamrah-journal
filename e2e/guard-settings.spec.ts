import { expect, test, type Page } from '@playwright/test'

import { accountByApi } from './account-api.ts'

/**
 * **The live guard's thresholds form, on the account** (5L-A-2). All of it is real: the form reads and writes the
 * route `5L-A` shipped (`/api/live/accounts/:id/guard-settings`), and the row is read back through it.
 *
 * What it holds: an account that never saved the form shows his current rules; a bad box is refused beside itself
 * and nothing is sent; what is saved reads back as typed; and an empty box is "off", stored as null.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

async function openTheForm(page: Page, name: string) {
  await page.goto('/#/accounts')
  await page.reload()
  await page.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: 'Edit' }).click()
  const form = page.locator('[data-guard-settings]')
  await expect(form.getByRole('heading', { name: 'Live guard' })).toBeVisible()
  return { form, box: (key: string) => form.locator(`[data-guard-setting="${key}"]`) }
}

const stored = async (page: Page, accountId: string): Promise<unknown> =>
  (await page.request.get(`/api/live/accounts/${accountId}/guard-settings`)).json()

test('an account that never saved the form shows his current rules, and R6 and R7 off', async ({ page }, testInfo) => {
  const name = `Guard form defaults (${testInfo.project.name})`
  await accountByApi(page, name, NO_RULES)
  const { box } = await openTheForm(page, name)
  await expect(box('noStopSeconds')).toHaveValue('60')
  await expect(box('revengeMinutes')).toHaveValue('15')
  await expect(box('drawdownMax')).toHaveValue('3.00')
  await expect(box('maxTrades')).toHaveValue('')
  await expect(box('allowedFrom')).toHaveValue('')
  await expect(box('allowedTo')).toHaveValue('')
  // 5L-B1: the budget and the profit lock by his rulings; the end of the broker's day empty until he measures it.
  await expect(box('budget')).toHaveValue('2.00')
  await expect(box('lockTrigger')).toHaveValue('2.00')
  await expect(box('lockLevel')).toHaveValue('1.00')
  await expect(box('rollover')).toHaveValue('')
  // 5L-B2: two adds — three legs — by ruling B8.
  await expect(box('maxAdds')).toHaveValue('2')
})

test('a bad box is refused beside itself, nothing is sent, and what was typed stays', async ({ page }, testInfo) => {
  const name = `Guard form refusals (${testInfo.project.name})`
  const accountId = await accountByApi(page, name, NO_RULES)
  const { form, box } = await openTheForm(page, name)
  const puts: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('/guard-settings')) puts.push(request.url())
  })

  await box('noStopSeconds').fill('0')
  await box('drawdownMax').fill('3.005')
  await box('allowedFrom').fill('09:00')
  await box('lockLevel').fill('2.01')
  await box('rollover').fill('24:00')
  await form.getByRole('button', { name: 'Save thresholds' }).click()

  await expect(form.getByText('Enter a percentage from 0.01 up to “Profit lock at”')).toBeVisible()
  await expect(form.getByText('Enter a time like 23:55.')).toBeVisible()
  await expect(form.getByText('Enter whole seconds from 1 to 3600')).toBeVisible()
  await expect(form.getByText('Enter a percentage from 0.01 to 100.00, like 3.00')).toBeVisible()
  await expect(form.getByText('Set both a start and a different end for the allowed hours, or leave both empty.')).toBeVisible()
  // Every bad box at once — five refusals, not the first one alone.
  await expect(form.getByRole('alert')).toHaveCount(5)
  await expect(box('noStopSeconds')).toHaveValue('0')
  await expect(box('drawdownMax')).toHaveValue('3.005')
  expect(puts).toEqual([])
  // Nothing was stored: the account is still on his current rules.
  expect(await stored(page, accountId)).toMatchObject({ no_stop_seconds: 60, drawdown_max_bp: 300, allowed_from_minute: null, lock_level_bp: 100, rollover_minute: null })
})

test('what is saved reads back as typed, an empty box is off, and the account’s own form stays open', async ({ page }, testInfo) => {
  const name = `Guard form save (${testInfo.project.name})`
  const accountId = await accountByApi(page, name, NO_RULES)
  const { form, box } = await openTheForm(page, name)

  await box('noStopSeconds').fill('45')
  await box('revengeMinutes').fill('')
  await box('drawdownMax').fill('2.5')
  await box('maxTrades').fill('3')
  await box('allowedFrom').fill('9:00')
  await box('allowedTo').fill('21:00')
  await box('budget').fill('1.5')
  await box('lockTrigger').fill('')
  await box('lockLevel').fill('')
  await box('rollover').fill('0:00')
  await box('maxAdds').fill('0')
  // 5L-B: the one switch. On unless he turns it off — and off is what is stored when he does.
  const recording = form.getByLabel('Record trades from MetaTrader automatically')
  await expect(recording).toBeChecked()
  await recording.uncheck()
  await form.getByRole('button', { name: 'Save thresholds' }).click()
  await expect(form.getByRole('status')).toHaveText('Saved.')

  expect(await stored(page, accountId)).toEqual({
    no_stop_seconds: 45, revenge_minutes: null, max_trades_per_day: 3, allowed_from_minute: 540, allowed_to_minute: 1_260, drawdown_max_bp: 250,
    budget_bp: 150, lock_trigger_bp: null, lock_level_bp: null, rollover_minute: 0, max_adds: 0, auto_record: 0,
  })
  // Midnight is a time, not "off": it comes back as 00:00, and the budget as it is stored.
  await expect(box('rollover')).toHaveValue('00:00')
  await expect(box('budget')).toHaveValue('1.50')
  // What the server stored is what is shown, and saving this form did not close or submit the account's.
  await expect(box('allowedFrom')).toHaveValue('09:00')
  await expect(box('drawdownMax')).toHaveValue('2.50')
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeVisible()

  const again = await openTheForm(page, name)
  await expect(again.form.getByLabel('Record trades from MetaTrader automatically')).not.toBeChecked()
  await expect(again.box('noStopSeconds')).toHaveValue('45')
  await expect(again.box('revengeMinutes')).toHaveValue('')
  await expect(again.box('maxTrades')).toHaveValue('3')
  await expect(again.box('allowedTo')).toHaveValue('21:00')
  await expect(again.box('lockTrigger')).toHaveValue('')
  await expect(again.box('rollover')).toHaveValue('00:00')
  // No add at all is a rule, not "off": it comes back as 0.
  await expect(again.box('maxAdds')).toHaveValue('0')
})
