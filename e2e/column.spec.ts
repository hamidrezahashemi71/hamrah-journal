import { expect, test, type Locator, type Page } from '@playwright/test'

import { apply } from './form-cases.ts'
import { dialogClosed, openADay } from './helpers.ts'

/**
 * **13a's shell, measured on screen** — PHASE4 spec §2, §3 and Part E.
 *
 * One centred column at most 600px wide in a window three times that; a position block that keeps every figure
 * and puts risk and R:R first, larger, at the trailing edge; a ledger whose figures hold their columns, so a plan
 * and the trade recorded from it line up; Jalali beside the Gregorian; and month arrows that point the way the
 * screen runs. Runs in both projects — every geometric check reads `<html dir>` where it depends on it (§7's
 * third standing rule).
 *
 * **Cannot see:** whether the block *reads* well (the owner's eye); the ledger's two-across layout below 26rem,
 * which nothing inside the column is narrow enough to reach (checked by screenshot on 13a); a Jalali date's
 * correctness, which is `jalali.test.ts`'s hand-written table.
 */

test.use({ viewport: { width: 1920, height: 1000 } })

const JALALI_MONTH = '(?:فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند)'

const rowOf = (page: Page, hashtag: string): Locator => page.locator('ol > li').filter({ hasText: hashtag })

/** A figure: the element holding its label span and its value span. */
const figure = (scope: Locator, label: string): Locator => scope.getByText(label, { exact: true }).locator('..')

async function boxOf(target: Locator, what: string): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await target.boundingBox()
  expect(box, `${what} is laid out`).not.toBeNull()
  return box ?? { x: Number.NaN, y: Number.NaN, width: Number.NaN, height: Number.NaN }
}

const isRtl = async (page: Page): Promise<boolean> => (await page.locator('html').getAttribute('dir')) === 'rtl'

test('every screen is one centred column, 600px at most, in a window three times as wide', async ({ page }) => {
  await openADay(page, 'Column')

  for (const screen of ['month', 'accounts'] as const) {
    if (screen === 'accounts') {
      await page.goto('/#/accounts')
      await expect(page.getByRole('button', { name: 'New account' })).toBeVisible()
    }
    const column = await boxOf(page.locator('[data-column]'), `the ${screen} column`)
    expect(column.width, `the ${screen} column is at most 600px`).toBeLessThanOrEqual(600)
    /** Centred in what the sidebar leaves (UX-1, D-367): it sits on the inline-start side, so which side depends on `dir`. */
    const nav = await boxOf(page.locator('[data-sidebar]'), 'the sidebar')
    const [start, end] = (await isRtl(page)) ? [0, nav.x] : [nav.x + nav.width, 1920]
    const before = column.x - start
    const after = end - (column.x + column.width)
    expect(Math.abs(before - after), `the ${screen} column has as much room on either side`).toBeLessThanOrEqual(1)

    if (screen === 'month') {
      for (const [name, part] of [
        ['the day strip', page.getByRole('tablist')],
        ['the open plans', page.getByRole('region', { name: /^Open plans/ })],
        ['the picker', page.getByRole('button', { name: '#note' })],
      ] as const) {
        const inner = await boxOf(part, name)
        expect(inner.x, `${name} starts inside the column`).toBeGreaterThanOrEqual(column.x)
        expect(inner.x + inner.width, `${name} ends inside the column`).toBeLessThanOrEqual(column.x + column.width)
      }
    }
  }
})

test('a plan leads with risk and R:R, keeps every figure, and its ledger lines up with the trade recorded from it', async ({ page }) => {
  await openADay(page, 'Position block')

  // 1.00% of 10,000.00 over a 1.00 stop on gold: 1.00 lot, which risks 100.00; a target 2.00 away is 2R.
  await page.getByRole('button', { name: '#plan' }).click()
  for (const step of [
    { label: 'Notes', fill: 'Buy the London dip' },
    // He picks gold: with two instruments the journal no longer picks one for him (D-273, D-305).
    { label: 'Symbol', select: 'XAUUSD' },
    { label: 'Entry', fill: '4400.00' },
    { label: 'Stop', fill: '4399.00' },
    { label: 'Target', fill: '4402.00' },
    { label: 'Time', fill: '1330' },
  ]) {
    await apply(page, step)
  }
  await page.getByRole('dialog').getByRole('button', { name: 'Add Plan' }).click()
  await dialogClosed(page)

  const plan = rowOf(page, '#plan')
  const strip = page.getByRole('region', { name: /^Open plans/ })
  // **Day 22 changed this claim** (D-306): it was "gold is the default", and is now "he picked gold".
  await expect(plan).toContainText('XAUUSD Long')
  const figures = [
    ['Risk', '100.00 USD · 1.00%'],
    ['R:R', '2.00'],
    ['Size', '1.00'],
    ['Entry', '4400.00'],
    ['Stop', '4399.00'],
    ['Target', '4402.00'],
  ] as const
  for (const [label, value] of figures) {
    await expect.soft(figure(plan, label), `${label} is on the card`).toHaveText(`${label}${value}`)
    await expect.soft(figure(strip, label), `${label} is in the open-plans strip`).toHaveText(`${label}${value}`)
  }

  // First in reading order, so a screen reader meets them first too.
  const text = (await plan.textContent()) ?? ''
  expect(text.indexOf('Risk'), 'risk comes before the size').toBeLessThan(text.indexOf('Size'))
  expect(text.indexOf('R:R'), 'R:R comes before the size').toBeLessThan(text.indexOf('Size'))

  // Above the ledger, larger than it, and at the trailing edge — which is where the ledger's last column ends.
  const [risk, rr, size, target] = await Promise.all([
    boxOf(figure(plan, 'Risk'), 'risk'),
    boxOf(figure(plan, 'R:R'), 'R:R'),
    boxOf(figure(plan, 'Size'), 'size'),
    boxOf(figure(plan, 'Target'), 'target'),
  ])
  expect(risk.y + risk.height, 'risk sits on the line above the ledger').toBeLessThanOrEqual(size.y + 1)
  const fontSize = (target_: Locator): Promise<number> =>
    target_.locator('[dir="ltr"]').evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))
  expect(await fontSize(figure(plan, 'Risk')), 'risk is printed larger than the size').toBeGreaterThan(await fontSize(figure(plan, 'Size')))
  const rtl = await isRtl(page)
  const trailing = (box: { x: number; width: number }): number => (rtl ? box.x : box.x + box.width)
  expect(Math.abs(trailing(rr) - trailing(target)), 'R:R ends at the trailing edge, where the ledger does').toBeLessThanOrEqual(1)

  // --- The trade, recorded from the strip with no size sent: its entry must not slide into the size's column.
  await strip.getByRole('button', { name: 'Record the trade' }).click()
  await apply(page, { label: 'Volume (lots)', fill: '' })
  await page.getByRole('dialog').getByRole('button', { name: 'Add Trade' }).click()
  await dialogClosed(page)

  const trade = rowOf(page, '#trade')
  await expect(figure(trade, 'Entry')).toHaveText('Entry4400.00')
  // The precondition for what follows: without a size, an unpinned grid would put Entry in the first column.
  await expect(trade.getByText('Size', { exact: true })).toHaveCount(0)
  const [planEntry, tradeEntry] = await Promise.all([boxOf(figure(plan, 'Entry'), "the plan's entry"), boxOf(figure(trade, 'Entry'), "the trade's entry")])
  expect(Math.abs(planEntry.x - tradeEntry.x), "the trade's entry sits under the plan's").toBeLessThanOrEqual(1)
  expect(Math.abs(planEntry.width - tradeEntry.width), 'in a column of the same width').toBeLessThanOrEqual(1)
})

test('the month and the day carry their Jalali names, and the month arrows point the way the screen runs', async ({ page }) => {
  await openADay(page, 'Jalali and arrows')

  const month = page.getByRole('heading', { level: 2 }).filter({ hasText: /^[A-Z][a-z]+ \d{4} · / })
  await expect(month, 'the Gregorian month, then its Jalali months in Persian words with Latin digits').toHaveText(
    new RegExp(`^[A-Z][a-z]+ \\d{4} · .*${JALALI_MONTH}.* \\d{4}$`),
  )
  await expect(
    page.getByText(new RegExp(`^\\d{1,2} [A-Z][a-z]{2} · \\d{1,2} ${JALALI_MONTH}$`)),
    'the selected day, in both calendars',
  ).toBeVisible()

  const rtl = await isRtl(page)
  const previous = page.getByRole('button', { name: 'Previous month' })
  const next = page.getByRole('button', { name: 'Next month' })
  await expect(previous, 'the earlier month points at the start edge').toHaveText(rtl ? '→' : '←')
  await expect(next, 'the later month points at the end edge').toHaveText(rtl ? '←' : '→')
  const [previousBox, nextBox] = await Promise.all([boxOf(previous, 'previous month'), boxOf(next, 'next month')])
  expect(rtl ? previousBox.x > nextBox.x : previousBox.x < nextBox.x, 'and it sits on that side of its pair').toBe(true)
})
