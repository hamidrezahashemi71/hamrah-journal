import { expect, test, type Locator, type Page } from '@playwright/test'

import { accountByApi } from './account-api.ts'
import { openSettings, saveSettings } from './helpers.ts'

/**
 * **The live guard's thresholds form, on the account** (5L-A-2). All of it is real: the form reads and writes the
 * route `5L-A` shipped (`/api/live/accounts/:id/guard-settings`), and the row is read back through it.
 *
 * What it holds: an account that never saved the form shows his current rules; a bad box is refused beside itself
 * and nothing is sent; what is saved reads back as typed; and an empty box is "off", stored as null.
 *
 * **UX-3:** a clock box writes its own colon, and a count or a percentage has two step buttons and answers the wheel
 * only while it holds the focus (D-435).
 *
 * **UX-6B (D-820):** the form is in Settings → «حساب» now, reached by the account row's pencil as before, and saved by the
 * category's one «ذخیره» — so what was stored is read on the form opened again by the same way in.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

async function openTheForm(page: Page, name: string) {
  await page.goto('/#/accounts')
  await page.reload()
  await page.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: 'Edit' }).click()
  await expect(page.locator('[data-settings-pane="account"]')).toBeVisible()
  const form = page.locator('[data-guard-settings]')
  // Its title is its legend since UX-12B-2's item 00: the block is a group of that name, the words on its border.
  await expect(form.locator('legend')).toHaveText('Live guard')
  await expect(form.locator('legend')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Live guard', exact: true })).toHaveAttribute('data-guard-settings')
  return { form, box: (key: string) => form.locator(`[data-guard-setting="${key}"]`) }
}

/**
 * **«قوانین پراپ», where PROP-2 moved it** (D-679): Settings → «حساب», under «قوانین روز» — saved by the category's one
 * «ذخیره» since UX-6B. The two PROP-1 cases below reach it here; what they type and what they hold of it are as PROP-1
 * wrote them. `press` is the bare press (a refusal is then read beside its box); `saveSettings` awaits «Saved.».
 */
async function openThePropRules(page: Page, accountId: string) {
  await openSettings(page, 'account', accountId)
  await page.reload()
  const form = page.locator('[data-prop-rules-form]')
  const press = async (): Promise<void> => { await page.locator('[data-settings-save]').click() }
  return { form, press, box: (key: string) => form.locator(`[data-guard-setting="${key}"]`) }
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
  // GREEN-2 (D-668): the most trades moved to Settings → «حساب» → «قوانین روز» — one place to set it (day-rules.spec.ts).
  await expect(box('maxTrades')).toHaveCount(0)
  await expect(box('allowedFrom')).toHaveValue('')
  await expect(box('allowedTo')).toHaveValue('')
  // 5L-B1: the budget and the profit lock by his rulings; the end of the broker's day empty until he measures it.
  await expect(box('budget')).toHaveValue('2.00')
  await expect(box('lockTrigger')).toHaveValue('2.00')
  await expect(box('lockLevel')).toHaveValue('1.00')
  await expect(box('rollover')).toHaveValue('')
  // 5L-B2: two adds — three legs — by ruling B8.
  await expect(box('maxAdds')).toHaveValue('2')
  // CTX-1: his v1 weights, as he says them.
  await expect(box('ctxWith')).toHaveValue('1.00')
  await expect(box('ctxRange')).toHaveValue('0.75')
  await expect(box('ctxAgainst')).toHaveValue('0.50')
  await expect(box('newsWeight')).toHaveValue('0.50')
  // PROP-1's limits moved to Settings → «حساب» → «قوانین پراپ» (D-679) — one place to set them.
  await expect(box('propOpenRisk')).toHaveCount(0)
})

/** PROP-1: the prop firm's limits are off until he sets them, of the day's start balance — read where they now live. */
test('an account that never saved the prop rules shows them off, of the day’s start balance', async ({ page }, testInfo) => {
  const accountId = await accountByApi(page, `Guard form prop defaults (${testInfo.project.name})`, NO_RULES)
  const { box } = await openThePropRules(page, accountId)
  await expect(box('propOpenRisk')).toHaveValue('')
  await expect(box('propFloating')).toHaveValue('')
  await expect(box('propBasis')).toHaveValue('balance_sod')
  // An empty box is "off": a press starts it from the least when the rule has no usual value.
  await box('propOpenRisk').locator('..').getByRole('button', { name: 'Increase' }).click()
  await expect(box('propOpenRisk')).toHaveValue('0.01')
})

/** PROP-1 (D-644): «قوانین پراپ» is a group of its own form (D-679) — one press saves it, and it reads back. */
test('the prop rules save and read back as typed, the equity chosen as their basis', async ({ page }, testInfo) => {
  const accountId = await accountByApi(page, `Guard form prop (${testInfo.project.name})`, NO_RULES)
  const { form, box } = await openThePropRules(page, accountId)
  // A group of its own, named by its legend.
  await expect(form.getByRole('group', { name: 'Prop rules' })).toBeVisible()

  await box('propOpenRisk').fill('2')
  await box('propFloating').fill('1.5')
  await box('propBasis').selectOption('equity_now')
  await saveSettings(page, 'account')

  expect(await stored(page, accountId)).toMatchObject({ prop_open_risk_max_bp: 200, prop_floating_loss_max_bp: 150, prop_basis: 'equity_now' })
  const again = await openThePropRules(page, accountId)
  await expect(again.box('propOpenRisk')).toHaveValue('2.00')
  await expect(again.box('propFloating')).toHaveValue('1.50')
  await expect(again.box('propBasis')).toHaveValue('equity_now')

  // An empty box switches its rule off again; a limit of nothing is refused beside itself.
  await again.box('propOpenRisk').fill('0')
  await again.press()
  await expect(again.form.getByText('Enter a percentage from 0.01 to 100.00, like 2.00 — or leave it empty to switch the rule off.')).toBeVisible()
  await again.box('propOpenRisk').fill('')
  await saveSettings(page, 'account')
  expect(await stored(page, accountId)).toMatchObject({ prop_open_risk_max_bp: null, prop_floating_loss_max_bp: 150 })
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
  await page.locator('[data-settings-save]').click()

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

test('what is saved reads back as typed, an empty box is off, and nothing is left unsaved', async ({ page }, testInfo) => {
  const name = `Guard form save (${testInfo.project.name})`
  const accountId = await accountByApi(page, name, NO_RULES)
  const { form, box } = await openTheForm(page, name)

  await box('noStopSeconds').fill('45')
  await box('revengeMinutes').fill('')
  await box('drawdownMax').fill('2.5')
  await box('allowedFrom').fill('9:00')
  await box('allowedTo').fill('21:00')
  await box('budget').fill('1.5')
  await box('lockTrigger').fill('')
  await box('lockLevel').fill('')
  await box('rollover').fill('0:00')
  await box('maxAdds').fill('0')
  await box('ctxAgainst').fill('0.4')
  // 5L-B: the one switch. On unless he turns it off — and off is what is stored when he does.
  const recording = form.getByLabel('Record trades from MetaTrader automatically')
  await expect(recording).toBeChecked()
  await recording.uncheck()
  // The colon is the mask's, and a colon he typed after one digit is honoured: these two are 09:00 and 00:00 on screen.
  await expect(box('allowedFrom')).toHaveValue('09:00')
  await expect(box('rollover')).toHaveValue('00:00')
  await saveSettings(page, 'account')
  // UX-6B: the pane stays, and with the edit written there is nothing left to save.
  await expect(page.locator('[data-settings-save]')).toBeDisabled()

  expect(await stored(page, accountId)).toEqual({
    no_stop_seconds: 45, revenge_minutes: null, allowed_from_minute: 540, allowed_to_minute: 1_260, drawdown_max_bp: 250,
    budget_bp: 150, lock_trigger_bp: null, lock_level_bp: null, rollover_minute: 0, max_adds: 0, auto_record: 0,
    ctx_with_bp: 10_000, ctx_range_bp: 7_500, ctx_against_bp: 4_000, news_weight_bp: 5_000,
    prop_open_risk_max_bp: null, prop_floating_loss_max_bp: null, prop_basis: 'balance_sod',
    // PROP-2: the firm's ceilings and the challenge are «قوانین پراپ»'s — off on an account that never saved them.
    prop_daily_dd_max_bp: null, prop_daily_dd_basis: 'equity_sod', prop_total_dd_max_bp: null, prop_total_dd_mode: 'static',
    prop_phase: null, prop_target_bp: null, prop_min_trading_days: null,
    // SURVIVE-1 (0046): R32, the second chance and the setup list are «قوانین پراپ»'s too — at their defaults.
    strategy_max_dd_r_hundredths: null, survival_safety_hundredths: 150, prop_chance_again: 0, allowed_setups: null,
    // GREEN-2: the day's rules are «قوانین روز»'s, not this form's — an account that never saved them keeps their defaults.
    max_trades_per_day: null, end_moods: ['IMPATIENT', 'GREEDY', 'ANGRY'], balance_intraday: null,
    // GREEN-3: «قوانین روز»'s two more, likewise at their defaults.
    first_touch_warning: 'تاچ اول — دو برندهٔ تاچ اول هر دو زیر 0.5R بودند', missed_urge_minutes: 60,
    // SIZE-CEIL-1 (0097): «قوانین روز»'s four of a new plan's ceiling, the owner's defaults.
    plan_min_bp: 10, day_stop_losses: 2, day_stop_group_seconds: 60, week_kill_r_hundredths: 400,
    // EXEC-1 (0044), UX-11 item 14 (0077): «اجرای پلن»'s switch and the lapse minutes, not this form's — OFF and 60 unsaved.
    executor_enabled: 0, plan_lapse_minutes: 60,
    // SMB7-C (0062): «هویت و چالش»'s two, not this form's — no sentence and the challenge off on an account that never saved them.
    identity_text: null, setup_challenge_from: null,
    // AI-1A (0048): «گفت‌وگو»'s three, the owner's defaults — not this form's.
    ai_model: 'claude-sonnet-5-5', ai_daily_budget_tokens: 50_000, ai_time_gates: 1,
    // PLAN-3 (0051): «قواعد پلن»'s stop buffers and K, the owner's defaults — not this form's.
    stop_atr_sp2l_hundredths: 100, stop_atr_blsh_hundredths: 100, stop_atr_trend_hundredths: 100, entry_far_atr_hundredths: 50,
  })
  const again = await openTheForm(page, name)
  // What the server stored is what is shown: `2.5` as `2.50`, the budget as it is stored.
  await expect(again.box('budget')).toHaveValue('1.50')
  await expect(again.box('allowedFrom')).toHaveValue('09:00')
  await expect(again.box('drawdownMax')).toHaveValue('2.50')
  await expect(again.form.getByLabel('Record trades from MetaTrader automatically')).not.toBeChecked()
  await expect(again.box('noStopSeconds')).toHaveValue('45')
  await expect(again.box('revengeMinutes')).toHaveValue('')
  await expect(again.box('allowedTo')).toHaveValue('21:00')
  await expect(again.box('lockTrigger')).toHaveValue('')
  // Midnight is a time, not "off": it comes back as 00:00.
  await expect(again.box('rollover')).toHaveValue('00:00')
  // No add at all is a rule, not "off": it comes back as 0.
  await expect(again.box('maxAdds')).toHaveValue('0')
  await expect(again.box('ctxAgainst')).toHaveValue('0.40')
})

test('a clock box writes its own colon, and a time that is not one is refused on save as it always was', async ({ page }, testInfo) => {
  const name = `Guard form clock (${testInfo.project.name})`
  const accountId = await accountByApi(page, name, NO_RULES)
  const { form, box } = await openTheForm(page, name)

  await box('rollover').pressSequentially('2355')
  await expect(box('rollover')).toHaveValue('23:55')
  // A backspace over the third digit takes the colon with it — it never sticks on it.
  await box('rollover').press('Backspace')
  await expect(box('rollover')).toHaveValue('23:5')
  await box('rollover').press('Backspace')
  await expect(box('rollover')).toHaveValue('23')
  await box('rollover').pressSequentially('55x9')
  await expect(box('rollover'), 'four digits and nothing else').toHaveValue('23:55')

  await box('allowedFrom').pressSequentially('0900')
  await expect(box('allowedFrom')).toHaveValue('09:00')
  // The mask does not judge: 25:99 can be typed, and the save refuses it with the sentence it always had.
  await box('allowedTo').pressSequentially('2599')
  await expect(box('allowedTo')).toHaveValue('25:99')
  await page.locator('[data-settings-save]').click()
  await expect(form.getByText('Enter a time like 09:00.')).toBeVisible()
  await expect(box('allowedTo')).toHaveAttribute('aria-invalid', 'true')
  await expect(box('allowedTo')).toHaveValue('25:99')
  expect(await stored(page, accountId)).toMatchObject({ rollover_minute: null, allowed_from_minute: null, allowed_to_minute: null })
})

test('a number box steps by its two buttons within its range, and by the wheel only while it holds the focus', async ({ page }, testInfo) => {
  const name = `Guard form steps (${testInfo.project.name})`
  await accountByApi(page, name, NO_RULES)
  const { form, box } = await openTheForm(page, name)
  const press = (target: Locator, label: 'Increase' | 'Decrease') => target.locator('..').getByRole('button', { name: label }).click()

  // A count moves by one, a percentage by a quarter.
  await press(box('noStopSeconds'), 'Increase')
  await expect(box('noStopSeconds')).toHaveValue('61')
  await press(box('noStopSeconds'), 'Decrease')
  await press(box('noStopSeconds'), 'Decrease')
  await expect(box('noStopSeconds')).toHaveValue('59')
  await press(box('drawdownMax'), 'Increase')
  await expect(box('drawdownMax')).toHaveValue('3.25')

  // It stops at the schema's least and most.
  await box('maxAdds').fill('10')
  await press(box('maxAdds'), 'Increase')
  await expect(box('maxAdds')).toHaveValue('10')
  await box('maxAdds').fill('0')
  await press(box('maxAdds'), 'Decrease')
  await expect(box('maxAdds')).toHaveValue('0')

  // An empty box is "off": a press starts it from the least when the rule has no usual value — R6's, now on Settings
  // («قوانین روز», day-rules.spec.ts), and the open-risk limit's, of the prop rules (D-679, the case above).

  // A clock has no one natural step, so no buttons; the account's own rules above have theirs.
  await expect(box('rollover').locator('..').getByRole('button')).toHaveCount(0)
  const maxRisk = page.getByLabel('Max risk per trade (%)')
  await press(maxRisk, 'Increase')
  await expect(maxRisk, 'empty starts from the figure its placeholder shows').toHaveValue('1.00')
  await press(maxRisk, 'Increase')
  await expect(maxRisk).toHaveValue('1.25')
  // Money has no step: the starting balance is a plain box.
  await expect(page.getByLabel('Starting balance').locator('..').getByRole('button')).toHaveCount(0)

  // --- The wheel. Focused: the box moves and the page does not.
  const scrollY = (): Promise<number> => page.evaluate(() => window.scrollY)
  const revenge = box('revengeMinutes')
  await revenge.focus()
  await revenge.hover()
  const held = await scrollY()
  await page.mouse.wheel(0, -100)
  await expect(revenge).toHaveValue('16')
  await page.mouse.wheel(0, 100)
  await page.mouse.wheel(0, 100)
  await expect(revenge).toHaveValue('14')
  expect(await scrollY(), 'the page stayed where it was').toBe(held)

  // Focused and empty: the wheel must not switch a rule on.
  await revenge.fill('')
  await page.mouse.wheel(0, -100)
  await page.mouse.wheel(0, 100)
  await expect(revenge).toHaveValue('')
  await revenge.fill('14')

  // Not focused, the pointer still over it: the page scrolls past, and the box is as it was.
  await form.locator('legend').click()
  await revenge.hover()
  await expect(revenge).not.toBeFocused()
  const before = await scrollY()
  await page.mouse.wheel(0, 100)
  await expect.poll(scrollY, 'the page scrolled').toBeGreaterThan(before)
  await expect(revenge).toHaveValue('14')
})
