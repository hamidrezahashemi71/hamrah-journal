import { expect, test } from '@playwright/test'

import { pick } from './form-cases.ts'
import { blur, dialogClosed, openADay, unfoldAll } from './helpers.ts'

/**
 * **The scratch calculator answers "what size?" and saves nothing.** Part 4 §18.
 *
 * The arithmetic is `shared/risk.ts`'s, held by its hand-computed table; this spec holds what that
 * table cannot: the key opens it, a typed account size really is the denominator, and closing leaves
 * the journal exactly as it was.
 */
test('C opens a calculator that sizes a position, follows the account size, and writes nothing', async ({ page }) => {
  await openADay(page, 'Scratch calculator')
  await blur(page)
  await page.keyboard.press('c')

  const dialog = page.getByRole('dialog')
  const box = (label: string) => dialog.getByLabel(label, { exact: true })
  await expect(dialog.getByRole('heading', { name: 'Position size' })).toBeVisible()

  // Starts from the account's derived balance — and, with two instruments, on none of them (D-305).
  await expect(box('Account size')).toHaveValue('10000.00')
  // 11d, A5: the account size is the denominator that gives Risk % its meaning, not a property of the
  // position — so it sits with the risk. And its hint says what the box really accepts: `20000` is fine.
  await expect(dialog.getByRole('group', { name: 'Risk and size' }).getByLabel('Account size', { exact: true })).toBeVisible()
  await expect(box('Account size')).toHaveAccessibleDescription(/^Up to two decimals/)
  // Symbol is a Radix control from 13b-2, and reports its value as `data-value` rather than `.value`.
  // **Day 22 changed this claim.** It asserted XAUUSD here — the journal's alphabetical guess. It now
  // asserts the box starts empty with the prices inert, and that HE picks gold (D-273, D-305, D-306).
  await expect(box('Symbol')).not.toHaveAttribute('data-value', /./)
  await expect(box('Entry')).toBeDisabled()
  await pick(page, 'Symbol', 'XAUUSD')
  await expect(box('Symbol')).toHaveAttribute('data-value', 'XAUUSD')

  await box('Entry').fill('4394.12')
  await box('Stop').fill('4389.12')
  const volume = box('Volume (lots)')
  await expect(volume).not.toHaveValue('')
  const sizedAtTenThousand = await volume.inputValue()

  // A what-if: a different account, the same 1.00% — so a different size, without touching a price.
  await box('Account size').fill('20000.00')
  await expect(volume).not.toHaveValue(sizedAtTenThousand)
  await expect(box('Risk %')).toHaveValue('1.00')

  // The owner's 19,900 screenshot (11d, A4): the boxes hold what he asked for — 1.00%, which is 199.00 —
  // and the read-out is the one place that reports what 0.19 lot really risks. Worked by hand in
  // `client/features/cards/risk/texts.test.ts`.
  await box('Account size').fill('19900.00')
  await box('Stop').fill('4384.12')
  await expect(box('Risk %')).toHaveValue('1.00')
  await expect(box('Risk amount')).toHaveValue('199.00')
  await expect(volume).toHaveValue('0.19')
  await expect(dialog.getByText('190.00 USD · 0.95%')).toBeVisible()

  await page.keyboard.press('Escape')
  await dialogClosed(page)

  // Nothing was written: no card on the day, no plan in the strip.
  await expect(page.locator('ol > li')).toHaveCount(0)
  await expect(page.getByRole('region', { name: /^Open plans/ }).getByText(/^Nothing open/)).toBeVisible()

  // And nothing was kept: it opens clean.
  await blur(page)
  await page.keyboard.press('c')
  await expect(page.getByRole('dialog').getByLabel('Entry', { exact: true })).toHaveValue('')
})

/**
 * **MetaTrader's Bid and Ask beside the entry he typed — while the quote is fresh, and gone when it is not** (PLAN-1
 * item 5; ADDENDUM_live_quotes.md §5: "a test where the connection stops and the displayed price must vanish").
 *
 * **What is stubbed, said plainly.** A test run has no connector (D-241), so the real route answers "no quote" — and
 * the first assertion below is that real answer: no line at all. Then the quote read is answered in the browser with
 * what the route would say for a fresh quote; that the route judges a quote's account, scale and age is
 * `quote.integration.test.ts`'s, and the arithmetic `shared/quote.test.ts`'s. What this proves is the screen.
 */
test('the calculator shows the terminal’s Bid and Ask against his entry, and the line vanishes when the reads stop', async ({ page }) => {
  await openADay(page, 'Calculator quote')
  await blur(page)
  await page.keyboard.press('c')

  const dialog = page.getByRole('dialog')
  const box = (label: string) => dialog.getByLabel(label, { exact: true })
  const line = dialog.locator('[data-calculator="quote"]')

  // --- The real answer of a journal with no terminal: nothing. Not an error, not a dash.
  await pick(page, 'Symbol', 'XAUUSD')
  await box('Entry').fill('4394.12')
  await box('Stop').fill('4389.12')
  await expect(line).toHaveCount(0)

  // --- A fresh quote: Bid 4394.50, Ask 4394.80, one second old when it was read.
  let answering = true
  await page.route('**/api/terminal/quote/**', async (route) => {
    if (!answering) return route.abort('connectionrefused')
    await route.fulfill({ json: { state: 'present', symbol: 'XAUUSD', price_scale: 100, bid_scaled: 439_450, ask_scaled: 439_480, age_seconds: 1, read_at: new Date().toISOString() } })
  })
  // The next read is the calculator's own, five seconds on: nothing here presses anything to make it happen.
  await expect(line).toBeVisible({ timeout: 12_000 })
  await expect(line).toContainText('MetaTrader: Bid 4394.50 · Ask 4394.80')
  // A buy is filled at the Ask: 4394.12 − 4394.80 = −0.68.
  await expect(line.locator('[data-quote-difference]')).toHaveAttribute('data-quote-difference', '-68')
  await expect(line).toContainText('Your entry is 0.68 below Ask.')

  // A sell is filled at the Bid: 4394.12 − 4394.50 = −0.38. (The stop is the calculator's to move; only the side matters here.)
  await pick(page, 'Direction', 'SHORT')
  await expect(line.locator('[data-quote-difference]')).toHaveAttribute('data-quote-difference', '-38')
  await expect(line).toContainText('Your entry is 0.38 below Bid.')
  await box('Entry').fill('4395.00')
  await expect(line).toContainText('Your entry is 0.50 above Bid.')
  await box('Entry').fill('4394.50')
  await expect(line).toContainText('Your entry is at Bid.')

  // --- The connection stops. The price does not grey out and does not stand: within its ten seconds it is gone.
  answering = false
  await expect(line).toHaveCount(0, { timeout: 20_000 })
  // And the calculation is untouched by any of it.
  await expect(box('Entry')).toHaveValue('4394.50')
})

/**
 * **A calculation becomes a `#plan` in one press, and a second scenario becomes its either/or** (PLAN-1, owner's
 * instruction 2026-10-13). Pressed through the browser, start to finish, because every part of the claim is about what
 * is on screen: the form opens with the calculator's own numbers, **nothing is written until he saves**, the
 * calculator is still there afterwards, and the two plans then name each other and count once as risk.
 *
 * Two dialogs are open at once here — the plan form over the calculator — so each is found by what only it holds,
 * never by `getByRole('dialog')`, which would be either.
 */
test('a calculation becomes a plan only when he saves it, and a second one its either/or alternative', async ({ page }) => {
  await openADay(page, 'Calculator to plan')
  await blur(page)
  await page.keyboard.press('c')

  const calculator = page.locator('dialog').filter({ has: page.locator('[data-calculator="to-plan"]') })
  const form = page.locator('dialog').filter({ has: page.locator('[data-scenario-fields]') })
  const toPlan = calculator.locator('[data-calculator="to-plan"]')
  const inCalculator = (label: string) => calculator.getByLabel(label, { exact: true })
  const inForm = (label: string) => form.getByLabel(label, { exact: true })
  const cards = page.locator('ol > li')
  const strip = page.locator('section').filter({ has: page.getByRole('heading', { name: /^Open plans/, includeHidden: true }) })

  // --- Half a calculation is not a plan: the button waits, and says for what.
  await expect(toPlan).toBeDisabled()
  await expect(calculator.getByText('Enter the symbol, entry, stop and size first.')).toBeVisible()

  await pick(page, 'Symbol', 'XAUUSD')
  await inCalculator('Entry').fill('4394.12')
  await inCalculator('Stop').fill('4389.12')
  await inCalculator('Target').fill('4404.12')
  await inCalculator('Target').press('Tab')
  await expect(inCalculator('Volume (lots)')).not.toHaveValue('')
  const lots = await inCalculator('Volume (lots)').inputValue()
  await expect(toPlan).toBeEnabled()

  // --- One press: the ordinary plan form, with the calculation in its boxes.
  await toPlan.click()
  await expect(form.getByRole('heading', { name: 'New plan' })).toBeVisible()
  await expect(inForm('Symbol')).toHaveAttribute('data-value', 'XAUUSD')
  await expect(inForm('Direction')).toHaveAttribute('data-value', 'LONG')
  await expect(inForm('Entry')).toHaveValue('4394.12')
  await expect(inForm('Stop')).toHaveValue('4389.12')
  await expect(inForm('Target')).toHaveValue('4404.12')
  await expect(inForm('Volume (lots)')).toHaveValue(lots)
  // The account size was the journal's own balance, so the percentage the form works out is the calculator's.
  await expect(inForm('Risk %')).toHaveValue(await inCalculator('Risk %').inputValue())

  // --- Nothing was written by the press. Cancelled, nothing exists — and the calculator kept its numbers.
  await expect(cards).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(form).toHaveCount(0)
  await expect(cards).toHaveCount(0)
  await expect(strip.getByText(/^Nothing open/)).toBeVisible()
  await expect(inCalculator('Entry')).toHaveValue('4394.12')

  // --- Again, and this time he saves it: one plan, and the calculator is still open and says so.
  await toPlan.click()
  await inForm('Scenario name').fill('Buy pullback')
  await inForm('Setup').selectOption({ label: 'SP2L v1.0' })
  await expect(inForm('Either/or with')).toHaveValue('')
  await form.getByRole('button', { name: 'Add Plan' }).click()
  await expect(form).toHaveCount(0)
  await expect(cards).toHaveCount(1)
  await expect(calculator.locator('[data-calculator="plan-saved"]')).toBeVisible()

  // --- The second scenario, from the same sitting: a sell above. The form offers the first plan as its alternative.
  await pick(page, 'Direction', 'SHORT')
  await inCalculator('Entry').fill('4410.00')
  await inCalculator('Stop').fill('4416.00')
  await inCalculator('Target').fill('4398.00')
  await inCalculator('Target').press('Tab')
  await expect(toPlan).toBeEnabled()
  await toPlan.click()
  await expect(inForm('Direction')).toHaveAttribute('data-value', 'SHORT')
  await expect(inForm('Entry')).toHaveValue('4410.00')
  await expect(inForm('Either/or with')).not.toHaveValue('')
  await expect(inForm('Either/or with').locator('option:checked')).toContainText('Buy pullback')
  await inForm('Scenario name').fill('Sell high')
  await form.getByRole('button', { name: 'Add Plan' }).click()
  await expect(form).toHaveCount(0)
  await expect(cards).toHaveCount(2)

  await page.keyboard.press('Escape')
  await dialogClosed(page)
  await unfoldAll(page)

  // --- Each plan names the other, and the first names its setup.
  const buy = cards.filter({ hasText: 'Buy pullback' }).filter({ has: page.locator('[data-scenario-label]', { hasText: 'Buy pullback' }) })
  const sell = cards.filter({ has: page.locator('[data-scenario-label]', { hasText: 'Sell high' }) })
  await expect(buy.locator('[data-scenario-siblings]')).toHaveText('Either/or with: Sell high')
  await expect(sell.locator('[data-scenario-siblings]')).toHaveText('Either/or with: Buy pullback')
  await expect(buy.locator('[data-plan-setup]')).toHaveText('Setup SP2L v1.0')
  await expect(sell.locator('[data-plan-setup]')).toHaveCount(0)
  // Neither was taken, so neither says the other was.
  await expect(page.locator('[data-scenario-not-taken]')).toHaveCount(0)

  // --- And together they are one risk: the strip lists both and counts the larger, saying so.
  await expect(strip.getByRole('listitem')).toHaveCount(2)
  await expect(strip.locator('[data-open-risk-grouped]')).toHaveText('Either/or plans are counted once, at the largest.')

  // --- The row is what the screen said: two plans in one group, each as it was calculated.
  const accountId = /#\/accounts\/([^/]+)/.exec(page.url())?.[1] ?? ''
  const plans = (await (await page.request.get(`/api/accounts/${accountId}/open-plans`)).json()) as {
    scenario_label: string; scenario_group_id: string | null; setup_id: string | null; direction: string
    entry_price_scaled: number; stop_price_scaled: number; target_price_scaled: number; volume_lots_hundredths: number; mt5_ticket: string | null
  }[]
  expect(plans.map((plan) => [plan.scenario_label, plan.direction, plan.entry_price_scaled, plan.stop_price_scaled, plan.target_price_scaled, plan.setup_id, plan.mt5_ticket])).toEqual([
    ['Buy pullback', 'LONG', 439_412, 438_912, 440_412, 'SP2L@1.0', null],
    ['Sell high', 'SHORT', 441_000, 441_600, 439_800, null, null],
  ])
  expect(plans[0]?.volume_lots_hundredths).toBe(Math.round(Number(lots) * 100))
  expect(plans[0]?.scenario_group_id).not.toBeNull()
  expect(plans[1]?.scenario_group_id).toBe(plans[0]?.scenario_group_id)
})
