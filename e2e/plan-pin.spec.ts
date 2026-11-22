import { expect, test, type Locator, type Page } from '@playwright/test'

import { DAY_CHANGED } from '../client/app/dayChanged.ts'
import { parseDecimalToScaled } from '../shared/price.ts'
import type { Card } from '../shared/schemas/card.ts'
import type { OpenPlan } from '../shared/schemas/plan-chart-lines.ts'
import { openADay, unfoldAll } from './helpers.ts'
import { accountOnPage, goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **«پنل پلن‌ها» — the open plans' numbers in a REAL always-on-top window** (PIN-1, D-1005, D-1006).
 *
 * Playwright 1.62's Chromium (151) has Document Picture-in-Picture and opens a real window on a real press. Playwright
 * sees that window as a page of the context, and its clicks are real input (PIN-1's probe). So this spec presses the
 * toolbar's button, reads the window it opened, presses a number in it, and reads the clipboard. That proves:
 * - the portal into another document;
 * - the stylesheets and `<html>`'s theme and direction it adopted;
 * - the copy through the window's own navigator;
 * - the refresh that follows the page.
 *
 * What the clipboard holds is compared with the **row the server returns**, parsed at its scale (copy-plan.spec's rule).
 *
 * **Cannot see:**
 * - that the window stays on top of MetaTrader, or where Chrome places it;
 * - the browser's own memory of its size. The window's viewport here is the context's emulated one, so a size is set
 *   by the test, not remembered;
 * - Edge;
 * - what MetaTrader makes of the paste.
 *
 * Those are the owner's browser list.
 */

const pinButton = (page: Page): Locator => page.getByRole('button', { name: 'Plans panel', exact: true })
const rowsOf = (panel: Page): Locator => panel.locator('[data-pin-row]')

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
})

test('with no Document Picture-in-Picture the toolbar draws no panel button', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'documentPictureInPicture', { value: undefined, configurable: true })
  })
  await openADay(page, 'Pin without API')
  expect(await page.evaluate(() => (window as { documentPictureInPicture?: unknown }).documentPictureInPicture), 'the API is gone').toBeUndefined()
  await expect(page.locator('[data-toolbar]').getByRole('button', { name: 'Accounts', exact: true }), 'the toolbar is drawn').toBeVisible()
  await expect(pinButton(page)).toHaveCount(0)
})

test('the panel lists the open plans, copies one number exactly, follows the page, and closes with the day view', async ({ page, context }) => {
  await openADay(page, 'Pin panel')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()

  const [panel] = await Promise.all([context.waitForEvent('page'), pinButton(page).click()])
  await expect(pinButton(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.locator('[data-plan-panel="ready"]')).toContainText('No open plan.')

  // The window is the journal's, in its look: the same direction and theme, and the same tokens on its body.
  const lookOf = (of: Page): Promise<string[]> =>
    of.evaluate(() => [document.documentElement.dir, document.documentElement.dataset.theme ?? '', getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).fontFamily])
  expect(await lookOf(panel)).toEqual(await lookOf(page))

  // Three plans written beside the page, then the page's own refresh — the event every write announces (D-845).
  const brief = await postCard(page, {
    account_id: accountId, kind: 'PLAN', day: today, symbol: 'XAUUSD', direction: 'LONG',
    entry_price_scaled: 335_842, stop_price_scaled: 335_210, target_price_scaled: 337_130,
    volume_lots_hundredths: 150, risk_pct_bp: 100, risk_input_mode: 'PERCENT',
  })
  const second = await postCard(page, goldPlan(accountId, today, 439_000, 10))
  // A prep plan before its trigger: a symbol and a side, every price still words in its text (UX-8 A1).
  const prep = await postCard(page, { account_id: accountId, kind: 'PLAN', day: today, symbol: 'XAUUSD', direction: 'SHORT', body: 'ورود ≈ 4170.4' })
  await page.evaluate((event) => { window.dispatchEvent(new Event(event)) }, DAY_CHANGED)

  const rowOf = (id: string): Locator => panel.locator(`[data-pin-row="${id}"]`)
  await expect(rowsOf(panel)).toHaveCount(3)
  await expect(rowOf(prep.id)).toContainText('Approximate figures — nothing to copy.')
  // Nothing to copy; its one ≈ line, the entry, is the one switch of its chart row (UX-11 item 3) — no other button.
  await expect(rowOf(prep.id).locator('[data-copy-value]')).toHaveCount(0)
  await expect(rowOf(prep.id).getByRole('button')).toHaveCount(1)
  await expect(rowOf(prep.id).locator('button[data-pin-line="entry"]')).toHaveCount(1)
  await expect(rowOf(brief.id).locator('[data-copy-value]')).toHaveCount(4)

  // One press on a number copies that number alone — the row's, parsed back at its scale.
  await page.evaluate(() => navigator.clipboard.writeText('before'))
  const entry = rowOf(brief.id).locator('[data-pin-figure="entry"]')
  await entry.click()
  await expect(entry).toHaveAttribute('data-state', 'copied')
  await expect(entry).toContainText('Copied')
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  const open = (await (await page.request.get(`/api/accounts/${accountId}/open-plans`)).json()) as Card[]
  const row = open.find((plan) => plan.id === brief.id)
  expect(copied).toBe('3358.42')
  expect(parseDecimalToScaled(copied, 100, 'entry')).toBe(row?.entry_price_scaled)
  await expect(entry, 'the caption comes back after its hold').toHaveAttribute('data-state', 'idle')

  // At about 320 px wide it is still usable: nothing runs off the window, no number is clipped.
  await panel.setViewportSize({ width: 320, height: 420 })
  expect(await panel.evaluate(() => document.documentElement.scrollWidth), 'no sideways scroll at 320 px').toBeLessThanOrEqual(320)
  expect(await panel.evaluate(() => [...document.querySelectorAll('[data-pin-value]')].filter((value) => value.scrollWidth > value.clientWidth).length), 'every number whole').toBe(0)

  // A plan set aside from the page leaves the panel within the page's own refresh — «Set aside» is in its body (UX-11A1).
  await unfoldAll(page)
  await page.locator(`[data-card-id="${second.id}"] [data-plan-withdraw]`).click()
  await expect(rowsOf(panel)).toHaveCount(2)
  await expect(rowOf(second.id)).toHaveCount(0)

  // Leaving the day view closes it (his Q2).
  await page.getByRole('button', { name: 'Accounts', exact: true }).click()
  await expect.poll(() => panel.isClosed()).toBe(true)
})

/**
 * **A plan's lines switched one by one from the panel** (UX-11 item 3, D-1067, D-1068): under its figures, a switch per
 * line, pressed while that line is on the chart. One off and the card's icon reads partly; every line off and the plan
 * is off the chart; the icon then puts it back whole. The panel's switch and the page's icon read the one answer.
 */
test('the panel switches a plan’s lines one by one; the card’s icon reads partly, and off when none is left', async ({ page, context }) => {
  await openADay(page, 'Pin lines')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const plan = await postCard(page, {
    account_id: accountId, kind: 'PLAN', day: today, symbol: 'XAUUSD', direction: 'LONG',
    entry_price_scaled: 335_842, stop_price_scaled: 335_210, target_price_scaled: 337_130,
    volume_lots_hundredths: 150, risk_pct_bp: 100, risk_input_mode: 'PERCENT',
  })
  await page.evaluate((event) => { window.dispatchEvent(new Event(event)) }, DAY_CHANGED)
  const icon = page.locator(`li[data-card-id="${plan.id}"] [data-chart-lines]`)
  await expect(icon, 'on from its first save (item 28)').toHaveAttribute('data-chart-lines', 'on')

  const [panel] = await Promise.all([context.waitForEvent('page'), pinButton(page).click()])
  const switchOf = (line: 'entry' | 'stop' | 'target'): Locator => panel.locator(`[data-pin-lines="${plan.id}"] button[data-pin-line="${line}"]`)
  const LINES = ['entry', 'stop', 'target'] as const
  for (const line of LINES) await expect(switchOf(line)).toHaveAttribute('aria-pressed', 'true')
  await expect(switchOf('stop')).toHaveAccessibleName('Stop line on the chart')

  // The stop off: the plan stays on the chart, partly.
  await switchOf('stop').click()
  await expect(switchOf('stop')).toHaveAttribute('aria-pressed', 'false')
  await expect(icon).toHaveAttribute('data-chart-lines', 'partly')
  await expect(icon).toHaveAttribute('aria-pressed', 'mixed')
  const open = (await (await page.request.get(`/api/accounts/${accountId}/open-plans`)).json()) as OpenPlan[]
  expect(open.find((one) => one.id === plan.id)?.chart_lines).toEqual({ entry: true, stop: false, target: true })

  // The entry and the target off too: nothing of it left drawn — the plan is off the chart.
  await switchOf('entry').click()
  await expect(switchOf('entry')).toHaveAttribute('aria-pressed', 'false')
  await switchOf('target').click()
  await expect(icon).toHaveAttribute('data-chart-lines', 'off')
  for (const line of LINES) await expect(switchOf(line)).toHaveAttribute('aria-pressed', 'false')

  // The card's icon puts it back whole: every line drawn again.
  await icon.click()
  await expect(icon).toHaveAttribute('data-chart-lines', 'on')
  for (const line of LINES) await expect(switchOf(line)).toHaveAttribute('aria-pressed', 'true')

  // At about 320 px the row still fits: nothing runs off the window, no switch's word is cut.
  await panel.setViewportSize({ width: 320, height: 420 })
  expect(await panel.evaluate(() => document.documentElement.scrollWidth), 'no sideways scroll at 320 px').toBeLessThanOrEqual(320)
  expect(await panel.evaluate(() => [...document.querySelectorAll('button[data-pin-line]')].filter((one) => one.scrollWidth > one.clientWidth).length), 'every switch whole').toBe(0)
})
