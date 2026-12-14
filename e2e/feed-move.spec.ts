import { expect, test, type Locator, type Page } from '@playwright/test'

import { CARD_ORDER_STORAGE_KEY } from '../client/features/cards/order/cardOrder.ts'
import { openADay, toastOf, unfoldAll } from './helpers.ts'
import { accountOnPage, goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **A card moved in its day's list** (FEED-MOVE-1, D-1184; his rulings of 2026-11-30 13:40): by its kind chip onto the gap
 * between two cards — a line says where — it stands there with a mark beside its time, and its time is the one he wrote. What
 * the rule refuses, both reading orders and the cards that travel with it are unit cases (`gap`, `offer`); the writes are
 * `feed-move.integration.test.ts`'s. Both projects run it, so both directions.
 */
const NOTES = [['09:00', 'Asia range.'], ['10:00', 'Swept the high.'], ['11:00', 'Waiting for the retest.']] as const

async function threeNotes(page: Page): Promise<void> {
  await openADay(page, 'Move')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  for (const [time, body] of NOTES) {
    await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, occurred_at: `${today}T${time}:00+03:30`, body })
  }
  await reread(page)
}

async function reread(page: Page): Promise<void> {
  await page.reload()
  await expect(page.locator('ol > li')).toHaveCount(3)
  await unfoldAll(page)
}

const row = (page: Page, text: string): Locator => page.locator('ol > li').filter({ hasText: text })
const prose = (page: Page): Locator => page.locator('ol > li [data-prose]')
const line = (page: Page): Locator => page.locator('[data-insertion-line]')
const box = async (target: Locator): Promise<{ x: number; y: number; width: number; height: number }> => {
  const found = await target.boundingBox()
  if (found === null) throw new Error('not drawn')
  return found
}

/** Takes a card by its chip — once the day has settled, which `hover` waits for — and holds it over another: at its middle, or 3 px inside its bottom edge. */
async function holdOver(page: Page, card: Locator, over: Locator, where: 'middle' | 'bottom'): Promise<void> {
  await card.locator('[data-card-chip]').hover()
  await page.mouse.down()
  await carryTo(page, over, where)
}
/** And one pixel more: a row newly entered hears `dragenter` alone, its first `dragover` with the next movement — which a hand never stops making. */
async function carryTo(page: Page, over: Locator, where: 'middle' | 'bottom'): Promise<void> {
  const target = await box(over)
  const [x, y] = [target.x + target.width / 2, where === 'middle' ? target.y + target.height / 2 : target.y + target.height - 3]
  await page.mouse.move(x, y, { steps: 6 })
  await page.mouse.move(x + 1, y)
}

test('a card dropped between two others stands there, marked, at its own time; undone it goes back; over a card it is still drawn under it', async ({ page }) => {
  await threeNotes(page)
  const [first, second, third] = NOTES.map(([, body]) => row(page, body)) as [Locator, Locator, Locator]
  const asHappened = NOTES.map(([, body]) => body)
  const asMoved = ['Asia range.', 'Waiting for the retest.', 'Swept the high.']

  // Over the gap: the line, on the hairline between the two, and no box. Over the card's middle: the box, and no line.
  await holdOver(page, third, first, 'bottom')
  await expect(line(page)).toHaveAttribute('data-insertion-line', 'between')
  await expect(page.locator('[data-drop-target]')).toHaveCount(0)
  const [drawn, below, list] = [await box(line(page)), await box(second), await box(first.locator('xpath=..'))]
  expect(Math.abs(drawn.y + drawn.height / 2 - below.y)).toBeLessThanOrEqual(1)
  expect(drawn.height).toBe(2)
  expect(drawn.width).toBeGreaterThanOrEqual(list.width - 2) // the list's own border
  await carryTo(page, first, 'middle')
  await expect(first).toHaveAttribute('data-drop-target', '')
  await expect(line(page)).toHaveCount(0)
  // Beside itself there is nothing to do, and nothing is offered.
  await carryTo(page, second, 'bottom')
  await expect(line(page)).toHaveCount(0)
  await expect(page.locator('[data-drop-target]')).toHaveCount(0)
  await carryTo(page, first, 'bottom')
  await expect(line(page)).toHaveCount(1)
  await page.mouse.up()

  await expect(prose(page)).toHaveText(asMoved)
  await expect(line(page)).toHaveCount(0)
  await expect(third.locator('time')).toHaveText('11:00')
  await expect(page.locator('[data-moved-mark]')).toHaveCount(1)
  await expect(third.getByRole('img', { name: 'Moved by you — not in time order' })).toBeVisible()

  // Within the fifteen seconds it goes back to its time, and is an unmoved card again.
  const strip = page.locator('[data-move-strip]')
  await expect(strip).toContainText(/Moved · 1[0-5] s/)
  await strip.getByRole('button', { name: 'Undo' }).click()
  await expect(toastOf(page, 'card-move')).toContainText('Back where it was')
  await expect(prose(page)).toHaveText(asHappened)
  await expect(page.locator('[data-moved-mark]')).toHaveCount(0)
  await expect(strip).toHaveCount(0)

  // In a narrow window: the line inside the list, the mark inside the time's column, nothing to scroll sideways to.
  await page.setViewportSize({ width: 390, height: 800 })
  await third.scrollIntoViewIfNeeded()
  await holdOver(page, third, first, 'bottom')
  await expect(line(page)).toHaveCount(1)
  const narrow = await box(line(page))
  expect(narrow.x).toBeGreaterThanOrEqual(0)
  expect(narrow.x + narrow.width).toBeLessThanOrEqual(390)
  await page.mouse.up()
  await expect(prose(page)).toHaveText(asMoved)
  const [mark, entry] = [await box(third.locator('[data-moved-mark]')), await box(third.locator('[data-card-header]'))]
  const rtl = (await page.evaluate(() => document.documentElement.dir)) === 'rtl'
  expect(rtl ? mark.x >= entry.x + entry.width : mark.x + mark.width <= entry.x, 'the mark stays in the time’s column').toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)

  // It is the journal that remembers it — and the middle of a card is the attach, by the order he reads: the card he moved up
  // is the older one now, whatever its time says.
  await reread(page)
  await expect(prose(page)).toHaveText(asMoved)
  await expect(page.locator('[data-moved-mark]')).toHaveCount(1)
  await second.scrollIntoViewIfNeeded()
  await holdOver(page, second, third, 'middle')
  await expect(third).toHaveAttribute('data-drop-target', '')
  await page.mouse.up()
  await expect(second).toHaveAttribute('data-nest', '1')
  await expect(prose(page)).toHaveText(asMoved)
})

/** Opens the «…» the keyboard is on, walks to an entry and presses it — no pointer, and no place in the menu assumed. */
async function pressEntry(page: Page, entry: Locator): Promise<void> {
  await page.keyboard.press('Enter')
  await expect(entry).toBeVisible()
  for (let press = 0; press < 30 && !(await entry.evaluate((item) => item === document.activeElement)); press += 1) await page.keyboard.press('ArrowDown')
  await expect(entry).toBeFocused()
  await page.keyboard.press('Enter')
}

/**
 * The keyboard's way (D-1185), newest first — his own default; the suite pins the oldest. Down, not up: that is the row React
 * moves in the list, and past a card taller than the window the page would stay where it was without him.
 */
test('by the keyboard alone: one row down past a trade, and again — the focus stays on the card’s «…», and the card in sight; a trade offers no move', async ({ page }) => {
  await openADay(page, 'Move by keys')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const tall = ['Asia range.', ...Array.from({ length: 30 }, (_, at) => `Line ${String(at + 1)}`)].join('\n\n')
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, occurred_at: `${today}T09:00:00+03:30`, body: tall })
  await postCard(page, { ...goldPlan(accountId, today, 439_000, 1), kind: 'TRADE', occurred_at: `${today}T10:00:00+03:30`, body: 'In at the retest.' })
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, occurred_at: `${today}T11:00:00+03:30`, body: 'Why I took it.' })
  await page.evaluate((key) => { window.localStorage.removeItem(key) }, CARD_ORDER_STORAGE_KEY)
  await reread(page)
  await expect(prose(page)).toHaveText(['Why I took it.', 'In at the retest.', /^Asia range\./])

  const menu = row(page, 'Why I took it.').locator('[data-card-menu]')
  const [up, down] = [page.locator('[data-move-step="up"]'), page.locator('[data-move-step="down"]')]
  await menu.focus()
  await pressEntry(page, down)
  await expect(prose(page)).toHaveText(['In at the retest.', 'Why I took it.', /^Asia range\./])
  await expect(menu).toBeFocused()
  await pressEntry(page, down)
  await expect(prose(page)).toHaveText(['In at the retest.', /^Asia range\./, 'Why I took it.'])
  await expect(menu).toBeFocused()
  await expect(menu, 'the card he moved is in sight').toBeInViewport()
  await expect(row(page, 'Why I took it.').locator('time')).toHaveText('11:00')

  // At the end of the list one of the two is shut; on a trade there is neither, nor a word about it.
  await page.keyboard.press('Enter')
  await expect(down).toHaveAttribute('aria-disabled', 'true')
  await expect(up).not.toHaveAttribute('aria-disabled')
  await page.keyboard.press('Escape')
  await row(page, 'In at the retest.').locator('[data-card-menu]').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-card-menu-content] [data-attach-fold]')).toBeVisible()
  await expect(page.locator('[data-move-step]')).toHaveCount(0)
})
