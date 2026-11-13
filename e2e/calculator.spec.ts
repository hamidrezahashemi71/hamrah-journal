import { expect, test } from '@playwright/test'

import { pick } from './form-cases.ts'
import { blur, dialogClosed, discardPrompt, openADay, pressAPlayIfAsked, toastOf, unfoldAll } from './helpers.ts'
import { openPlansOf } from './journal-api.ts'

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

  // --- A calculation in the boxes is closed only on purpose (D-574): never by a click beside it, and Esc asks first —
  // a second Esc is «Keep editing», so a reflexive pair of presses still loses nothing.
  await page.mouse.click(5, 5)
  await expect(discardPrompt(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(discardPrompt(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(discardPrompt(page)).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await expect(box('Entry')).toHaveValue('4394.12')
  await expect(box('Stop')).toHaveValue('4384.12')
  await expect(volume).toHaveValue('0.19')
  await dialog.getByText('Close', { exact: true }).click() // the footer's, not the × that shares its name
  await dialogClosed(page)

  // Nothing was written: no card on the day, no open plan on the server (the strip that said so left in D-811).
  await expect(page.locator('ol > li')).toHaveCount(0)
  expect(await openPlansOf(page)).toHaveLength(0)

  // And nothing was kept: it opens clean.
  await blur(page)
  await page.keyboard.press('c')
  await expect(page.getByRole('dialog').getByLabel('Entry', { exact: true })).toHaveValue('')
  // On the symbol he used here last — gold, of the two — where it opened on none the first time (D-537).
  await expect(page.getByRole('dialog').getByLabel('Symbol', { exact: true })).toHaveAttribute('data-value', 'XAUUSD')

  // --- With nothing typed, a click beside it still does nothing — and Esc closes it.
  await page.mouse.click(5, 5)
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await dialogClosed(page)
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
 * **The entry starts from MetaTrader's quote, and is his from the first key he presses** (owner's instruction,
 * 2026-10-13, D-537). Ask for a buy, Bid for a sell, marked while it is still the quote's; a value he typed is never
 * replaced by a later read; the two buttons put the quote in on his press; and with no quote the box is simply empty.
 *
 * Stubbed as the test above stubs it: the quote read is answered in the browser. The e2e account defines gold at two
 * decimals and US30 at one; three decimals are `entryFromQuote.test.ts`'s. Red first, against this spec alone: with
 * the fill switched off the entry stayed empty; with the "typed" record dropped Esc closed a calculator holding a
 * stop he had typed; and with the fill sent through the form's own entry edit again (`setText`), the stop, the target
 * and the size it must not produce were there (D-540).
 */
test('the calculator’s entry is filled from the quote until he types, and never over what he typed', async ({ page }) => {
  const quotes: Record<string, { price_scale: number; bid_scaled: number; ask_scaled: number } | null> = {
    XAUUSD: { price_scale: 100, bid_scaled: 439_450, ask_scaled: 439_480 },
    US30: null,
  }
  await page.route('**/api/terminal/quote/**', async (route) => {
    const symbol = new URL(route.request().url()).pathname.split('/').at(-1) ?? ''
    const quote = quotes[symbol]
    await route.fulfill({ json: quote === null || quote === undefined
      ? { state: 'absent', reason: 'stale' }
      : { state: 'present', symbol, ...quote, age_seconds: 1, read_at: new Date().toISOString() } })
  })
  await openADay(page, 'Calculator prefill')
  await blur(page)
  await page.keyboard.press('c')

  const dialog = page.getByRole('dialog')
  const box = (label: string) => dialog.getByLabel(label, { exact: true })
  const line = dialog.locator('[data-calculator="quote"]')
  const mark = dialog.locator('[data-calculator="entry-source"]')
  const put = (side: 'BID' | 'ASK') => dialog.locator(`[data-calculator-put="${side}"]`)

  // --- A closed market, or no terminal: no quote, so nothing is filled, nothing is offered and nothing is said.
  await pick(page, 'Symbol', 'US30')
  await expect(box('Entry')).toBeEnabled()
  await expect(box('Entry')).toHaveValue('')
  await expect(mark).toHaveCount(0)
  await expect(put('ASK')).toHaveCount(0)
  await expect(dialog.getByRole('alert')).toHaveCount(0)

  // --- Gold, a buy: the Ask, at two decimals, and marked as MetaTrader's. The quote gives the entry and nothing
  // else (owner's ruling, 2026-10-13, D-540): no stop, no target, no size — a size worked out from a stop he never
  // chose is a risk figure he may trust by mistake. (An entry he types starts none of them either since PLAN-3, D-835.)
  await pick(page, 'Symbol', 'XAUUSD')
  await expect(box('Entry')).toHaveValue('4394.80')
  await expect(mark).toHaveText('From MetaTrader')
  await expect(box('Stop')).toHaveValue('')
  await expect(box('Target')).toHaveValue('')
  await expect(box('Volume (lots)')).toHaveValue('')

  // --- Still the quote's and nothing typed, so a sell is the Bid — and still nothing beside it.
  await pick(page, 'Direction', 'SHORT')
  await expect(box('Entry')).toHaveValue('4394.50')
  await expect(box('Stop')).toHaveValue('')
  await expect(box('Target')).toHaveValue('')
  await expect(box('Volume (lots)')).toHaveValue('')
  await expect(mark).toBeVisible()

  // --- He types: it is his, the mark goes, and the next reads — at another price — leave it alone.
  await box('Entry').fill('4390.00')
  await expect(mark).toHaveCount(0)
  quotes.XAUUSD = { price_scale: 100, bid_scaled: 439_500, ask_scaled: 439_530 }
  await expect(line).toContainText('Bid 4395.00', { timeout: 12_000 })
  await expect(box('Entry')).toHaveValue('4390.00')
  // Emptied by him is not "empty": nothing is written back into it.
  await box('Entry').fill('')
  quotes.XAUUSD = { price_scale: 100, bid_scaled: 439_600, ask_scaled: 439_630 }
  await expect(line).toContainText('Bid 4396.00', { timeout: 12_000 })
  await expect(box('Entry')).toHaveValue('')

  // --- The two buttons are his own press: each puts its side of the quote in, as it is now.
  await put('ASK').click()
  await expect(box('Entry')).toHaveValue('4396.30')
  await expect(mark).toBeVisible()
  await put('BID').click()
  await expect(box('Entry')).toHaveValue('4396.00')
  await expect(put('ASK')).toHaveAccessibleName('Put Ask in Entry')

  // --- A stop he typed stays where he put it (WRAP-1 item 1, owner 2026-10-14): a press moves the entry alone, and the
  // size follows the new distance. Before this it moved the stop and target with the entry.
  await box('Stop').fill('4398.00')
  await expect(box('Target')).toHaveValue('') // no target is ever offered from the stop (D-835)
  const sizedAtBid = await box('Volume (lots)').inputValue()
  await put('ASK').click()
  await expect(box('Entry')).toHaveValue('4396.30')
  await expect(box('Stop')).toHaveValue('4398.00')
  await expect(box('Target')).toHaveValue('')
  await expect(box('Volume (lots)')).not.toHaveValue(sizedAtBid)
  await expect(box('Volume (lots)')).not.toHaveValue('')

  // --- He has typed here, so Esc asks; «Close» on the question closes it. Nothing was written anywhere.
  await page.keyboard.press('Escape')
  await discardPrompt(page).getByRole('button', { name: 'Close' }).click()
  await dialogClosed(page)
  await expect(page.locator('ol > li')).toHaveCount(0)

  // --- Opened again: on gold, the symbol used last, filled from the quote — and with nothing of his in it, Esc closes it.
  await blur(page)
  await page.keyboard.press('c')
  await expect(box('Symbol')).toHaveAttribute('data-value', 'XAUUSD')
  await expect(box('Entry')).toHaveValue('4396.30')
  await expect(mark).toBeVisible()
  await page.keyboard.press('Escape')
  await dialogClosed(page)

  // --- And once more: a stop of his own beside the quote's entry. Now a change of side replaces nothing at all.
  await blur(page)
  await page.keyboard.press('c')
  await expect(box('Entry')).toHaveValue('4396.30')
  // A button is his own press, and — like the fill — it puts a price in and no stop, target or size with it.
  await put('BID').click()
  await expect(box('Entry')).toHaveValue('4396.00')
  await expect(box('Stop')).toHaveValue('')
  await expect(box('Target')).toHaveValue('')
  await expect(box('Volume (lots)')).toHaveValue('')
  await put('ASK').click()
  await expect(box('Entry')).toHaveValue('4396.30')
  // The risk he asks for in money, before any stop: the fill left the risk his — it is not back at 1.00%.
  await box('Risk amount').fill('33.33')
  await expect(box('Volume (lots)')).toHaveValue('')
  // The stop he types is what the size waits for — and no target is offered from it (D-835): 6.30 away,
  // and 33.33 USD over 630.00 USD a lot is 0.05 lot (0.06 would risk 37.80).
  await box('Stop').fill('4390.00')
  await expect(box('Target')).toHaveValue('')
  await expect(box('Volume (lots)')).toHaveValue('0.05')
  // The boxes settle, as they always have, on the request a card can record: 0.33% of 10,000.00 (`settleMoneyRequest`).
  await expect(box('Risk %')).toHaveValue('0.33')
  await pick(page, 'Direction', 'SHORT')
  await expect(line).toContainText('above Bid')
  await expect(box('Entry')).toHaveValue('4396.30')
  await expect(box('Stop')).toHaveValue('4390.00')
  // A stop of his own: Esc asks, and «Keep editing» leaves every box as it was.
  await page.keyboard.press('Escape')
  await discardPrompt(page).getByRole('button', { name: 'Keep editing' }).click()
  await expect(discardPrompt(page)).toHaveCount(0)
  await expect(box('Stop')).toHaveValue('4390.00')
  await dialog.getByText('Close', { exact: true }).click() // the footer's, not the × that shares its name
  await dialogClosed(page)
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
  // A click beside the two never closes either (D-574). The form holds only what the press put there — none of it his
  // edit — so Esc closes it at once; the calculator under it never heard that Esc and keeps its numbers.
  await page.mouse.click(5, 5)
  await expect(form).toHaveCount(1)
  await expect(inForm('Entry')).toHaveValue('4394.12')
  await page.keyboard.press('Escape')
  await expect(form).toHaveCount(0)
  await expect(calculator).toHaveCount(1)
  await expect(discardPrompt(page)).toHaveCount(0)
  await expect(cards).toHaveCount(0)
  expect(await openPlansOf(page)).toHaveLength(0)
  await expect(inCalculator('Entry')).toHaveValue('4394.12')

  // --- Again, and this time he saves it: one plan, and the calculator is still open and says so.
  await toPlan.click()
  await inForm('Scenario name').fill('Buy pullback')
  // PLAY-1A (D-992): the plan's setup is its play, one press on its chips.
  await form.locator('[data-chips="plan-play"] [data-chip="SP2L@1.0"]').click()
  await expect(inForm('Either/or with')).toHaveValue('')
  await pressAPlayIfAsked(page) // PLAY-1A (D-992): a #plan saves with a play pressed
  await form.getByRole('button', { name: 'Add Plan' }).click()
  await expect(form).toHaveCount(0)
  await expect(cards).toHaveCount(1)
  await expect(toastOf(page, 'calculator-plan')).toHaveCount(1)
  await expect(toastOf(page, 'calculator-plan')).toBeVisible()
  await expect(toastOf(page, 'calculator-plan')).toContainText('Plan saved. You can compute another scenario.')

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
  await pressAPlayIfAsked(page) // PLAY-1A (D-992): a #plan saves with a play pressed
  await form.getByRole('button', { name: 'Add Plan' }).click()
  await expect(form).toHaveCount(0)
  await expect(cards).toHaveCount(2)

  await calculator.getByText('Close', { exact: true }).click() // the footer's, not the × that shares its name
  await dialogClosed(page)
  await unfoldAll(page)

  // --- Each plan names the other, and each its own play — the first SP2L, the second «بدون پلی», pressed (PLAY-1A, D-992).
  const buy = cards.filter({ hasText: 'Buy pullback' }).filter({ has: page.locator('[data-scenario-label]', { hasText: 'Buy pullback' }) })
  const sell = cards.filter({ has: page.locator('[data-scenario-label]', { hasText: 'Sell high' }) })
  await expect(buy.locator('[data-scenario-siblings]')).toHaveText('Either/or with: Sell high')
  await expect(sell.locator('[data-scenario-siblings]')).toHaveText('Either/or with: Buy pullback')
  await expect(buy.locator('[data-plan-setup]')).toHaveText('Setup SP2L v1.0')
  await expect(sell.locator('[data-plan-setup]')).toHaveText('Setup No setup (discretionary)')
  // Neither was taken, so neither says the other was.
  await expect(page.locator('[data-scenario-not-taken]')).toHaveCount(0)

  // «پلن‌های باز» said «counted once, at the largest» here until it left (UX-6A item 3, D-811); `openRisk.test.ts` holds the sum.

  // --- The row is what the screen said: two plans in one group, each as it was calculated.
  const accountId = /#\/accounts\/([^/]+)/.exec(page.url())?.[1] ?? ''
  const plans = (await (await page.request.get(`/api/accounts/${accountId}/open-plans`)).json()) as {
    scenario_label: string; scenario_group_id: string | null; setup_id: string | null; direction: string
    entry_price_scaled: number; stop_price_scaled: number; target_price_scaled: number; volume_lots_hundredths: number; mt5_ticket: string | null
  }[]
  expect(plans.map((plan) => [plan.scenario_label, plan.direction, plan.entry_price_scaled, plan.stop_price_scaled, plan.target_price_scaled, plan.setup_id, plan.mt5_ticket])).toEqual([
    ['Buy pullback', 'LONG', 439_412, 438_912, 440_412, 'SP2L@1.0', null],
    ['Sell high', 'SHORT', 441_000, 441_600, 439_800, 'NONE', null], // «بدون پلی», pressed (PLAY-1A, D-992)
  ])
  expect(plans[0]?.volume_lots_hundredths).toBe(Math.round(Number(lots) * 100))
  expect(plans[0]?.scenario_group_id).not.toBeNull()
  expect(plans[1]?.scenario_group_id).toBe(plans[0]?.scenario_group_id)
})
