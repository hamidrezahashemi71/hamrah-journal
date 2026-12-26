import { expect, test, type Locator, type Page } from '@playwright/test'

import { DAY_CHANGED } from '../client/app/dayChanged.ts'
import { panelSizeOf } from '../client/features/plan-pin/pip.ts'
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
/** PANEL-2: the head's one chart icon, which shows or puts away every plan's line switches (his Q2 = A). */
const linesIcon = (panel: Page): Locator => panel.locator('[data-pin-lines-shown]')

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
  // Nothing to copy, its lots included; its chart switches are put away with every plan's (PANEL-2) — no button at all.
  await expect(rowOf(prep.id).locator('[data-copy-value]')).toHaveCount(0)
  await expect(rowOf(prep.id).getByRole('button')).toHaveCount(0)
  await expect(rowOf(brief.id).locator('[data-copy-value]')).toHaveCount(4)
  // Two lines (PANEL-2, his Q1 = A): when · side · symbol · lots, then «E · SL · TP» — no boxes.
  await expect(rowOf(brief.id).locator('[data-pin-meta]')).toContainText('XAUUSD')
  await expect(rowOf(brief.id).locator('[data-pin-meta] [data-pin-figure="volume"]')).toHaveText('1.50')
  await expect(rowOf(brief.id).locator('[data-pin-prices]')).toHaveText(/^E\s*3358\.42\s*SL\s*3352\.10\s*TP\s*3371\.30\s*$/)

  // One press on a number copies that number alone — the row's, parsed back at its scale.
  await page.evaluate(() => navigator.clipboard.writeText('before'))
  const entry = rowOf(brief.id).locator('[data-pin-figure="entry"]')
  await entry.click()
  await expect(entry).toHaveAttribute('data-state', 'copied')
  await expect(entry.locator('[data-pin-sign="copied"] svg'), 'its tick, in the place the sign always keeps').toHaveCount(1)
  await expect(panel.getByRole('status')).toHaveText('Copied')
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

  let [panel] = await Promise.all([context.waitForEvent('page'), pinButton(page).click()])
  const switchOf = (line: 'entry' | 'stop' | 'target'): Locator => panel.locator(`[data-pin-lines="${plan.id}"] button[data-pin-line="${line}"]`)
  const LINES = ['entry', 'stop', 'target'] as const

  // Put away by default behind the head's one chart icon (PANEL-2, his Q2 = A); pressed, every plan's row shows — and
  // stays shown when the window is opened again (remembered in this browser).
  await expect(linesIcon(panel)).toHaveAttribute('aria-pressed', 'false')
  await expect(panel.locator('[data-pin-lines]')).toHaveCount(0)
  await linesIcon(panel).click()
  await expect(linesIcon(panel)).toHaveAttribute('aria-pressed', 'true')
  await pinButton(page).click()
  await expect.poll(() => panel.isClosed()).toBe(true)
  ;[panel] = await Promise.all([context.waitForEvent('page'), pinButton(page).click()])
  await expect(linesIcon(panel)).toHaveAttribute('aria-pressed', 'true')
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

/**
 * **A two-target plan is two rows, one per half** (PLAN-PARTS-2, D-1246): in the real window at 320 px, both whole at the height it asks
 * for; a press on the second half's lots and target copies that half's, never the plan's total or its first target.
 */
test('a two-target plan is two rows to copy, whole at the size the window opens at', async ({ page, context }) => {
  await openADay(page, 'Pin halves')
  const accountId = accountOnPage(page)
  const plan = await postCard(page, { ...goldPlan(accountId, todayAndYesterday().today, 439_000, 17), target2_price_scaled: 441_000, part1_lots_hundredths: 9 })
  await page.evaluate((event) => { window.dispatchEvent(new Event(event)) }, DAY_CHANGED)
  await expect(page.locator(`[data-card-id="${plan.id}"]`), 'the page has it before the window’s size is asked').toBeVisible()
  const [panel] = await Promise.all([context.waitForEvent('page'), pinButton(page).click()])
  await panel.setViewportSize(panelSizeOf(2, 'tabbed'))
  await expect(rowsOf(panel)).toHaveCount(2)
  const half = (which: 1 | 2): Locator => panel.locator(`[data-pin-row="${plan.id}"][data-pin-half="${String(which)}"]`)
  await expect(half(1).locator('[data-pin-meta]')).toContainText('First half')
  const valuesOf = (which: 1 | 2): Promise<(string | null)[]> => half(which).locator('[data-copy-value]').evaluateAll((all) => all.map((one) => one.getAttribute('data-copy-value')))
  expect(await valuesOf(1)).toEqual(['0.09', '4400.00', '4390.00', '4404.00'])
  expect(await valuesOf(2)).toEqual(['0.08', '4400.00', '4390.00', '4410.00'])
  for (const [field, value] of [['volume', '0.08'], ['target', '4410.00']] as const) {
    await half(2).locator(`[data-pin-figure="${field}"]`).click()
    await expect(half(2).locator(`[data-pin-figure="${field}"]`)).toHaveAttribute('data-state', 'copied')
    await expect(half(1).locator(`[data-pin-figure="${field}"]`), 'the other half says nothing').toHaveAttribute('data-state', 'idle')
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(value)
  }
  expect(await panel.locator('[data-pin-list]').evaluate((list) => [list.scrollHeight - list.clientHeight, document.documentElement.scrollWidth > 320]), 'both rows whole, no sideways scroll').toEqual([0, false])
})

/**
 * **Four plans in one view, a fifth scrolls** (PANEL-2, D-1132; his ruling of 2026-11-30): at the size the window is asked
 * for with four open plans (`panelSizeOf(4)`, the context's viewport standing in for the window — Chrome's own memory of
 * his size is not seen here), the four compact blocks are whole with nothing scrolling; a fifth makes the list scroll
 * under the head, which stays where it is. The window is never resized by the page (scope-warden: a resize was cut).
 */
test('four open plans fit the window it opens at, its tabs too; a fifth scrolls under the head', async ({ page, context }) => {
  await openADay(page, 'Pin four')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  for (const stop of [439_000, 438_900, 438_800, 438_700]) await postCard(page, goldPlan(accountId, today, stop, 10))
  await page.evaluate((event) => { window.dispatchEvent(new Event(event)) }, DAY_CHANGED)

  const [panel] = await Promise.all([context.waitForEvent('page'), pinButton(page).click()])
  // The module gives the panel its tabs, so the window opens at the tabbed height (`PlanPinButton`'s own ask).
  await panel.setViewportSize(panelSizeOf(4, 'tabbed'))
  await expect(rowsOf(panel)).toHaveCount(4)
  await expect(panel.getByRole('tab', { name: 'Plans' }), 'the plans’ own tab, as it opens').toHaveAttribute('aria-selected', 'true')
  const list = panel.locator('[data-pin-list]')
  const overflow = (): Promise<{ list: number; page: number }> => list.evaluate((element) => ({
    list: element.scrollHeight - element.clientHeight,
    page: document.documentElement.scrollHeight - document.documentElement.clientHeight,
  }))
  expect(await overflow(), 'four plans whole, nothing scrolls').toEqual({ list: 0, page: 0 })
  expect(await panel.evaluate(() => document.documentElement.scrollWidth), 'no sideways scroll at 320 px').toBeLessThanOrEqual(320)

  await postCard(page, goldPlan(accountId, today, 438_600, 10))
  await page.evaluate((event) => { window.dispatchEvent(new Event(event)) }, DAY_CHANGED)
  await expect(rowsOf(panel)).toHaveCount(5)
  const after = await overflow()
  expect(after.list, 'the fifth scrolls inside the list').toBeGreaterThan(0)
  expect(after.page, 'the window itself never scrolls: the head stays').toBe(0)
  await expect(panel.locator('[data-plan-panel] h1')).toBeInViewport()
})
