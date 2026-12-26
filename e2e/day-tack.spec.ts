import { expect, test, type Locator, type Page } from '@playwright/test'

import { accountByApi, openDayOf } from './account-api.ts'
import { toastOf } from './helpers.ts'
import { goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **Up to two cards «سنجاق» at the top of their day** (DAY-PIN-1, D-1117, D-1118; his rulings of 2026-11-23 14:46), as he uses it:
 * the press beside ★ on two cards and the rows that point at them, in tack order whatever the day's order, density or filter; a
 * third refused, the two named; a row's press; the bin and its undo; two days. Both projects run it, so both directions. What the
 * journal holds is the integration tests'; this holds what is drawn, where, and what a press does.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
type Made = { id: string; ref: string }

const card = (page: Page, one: Made): Locator => page.locator(`ol > li[data-card-id="${one.id}"]`)
const press = (page: Page, one: Made): Locator => card(page, one).locator('[data-day-tack]')
const tops = (page: Page): Locator => page.locator('[data-day-tack-row]')
const top = (page: Page, one: Made): Locator => page.locator(`[data-day-tack-row="${one.id}"]`)
/** The day's top, as it is drawn, card by card. */
const expectTop = (page: Page, cards: readonly Made[]): Promise<void> =>
  expect.poll(() => tops(page).evaluateAll((rows) => rows.map((row) => row.getAttribute('data-day-tack-row')))).toEqual(cards.map((one) => one.id))

async function makers(page: Page, name: string): Promise<{ accountId: string; today: string; yesterday: string; note: (time: string, body: string, more?: { day?: string; under_card_id?: string }) => Promise<Made>; plan: (time: string, body: string) => Promise<Made> }> {
  const accountId = await accountByApi(page, name, NO_RULES)
  const { today, yesterday } = todayAndYesterday()
  const at = (day: string, time: string): string => `${day}T${time}:00+03:30`
  return {
    accountId, today, yesterday,
    note: async (time, body, more = {}) => (await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, occurred_at: at(more.day ?? today, time), body, ...more })) as Made,
    plan: async (time, body) => (await postCard(page, { ...goldPlan(accountId, today, 439_600, 16), occurred_at: at(today, time), body })) as Made,
  }
}

test('two cards stand at the day’s top in the order he tacked them — whatever the day’s order, density or filter — and a third is refused, both named', async ({ page }) => {
  const { accountId, today, note, plan } = await makers(page, 'Tack two')
  const early = await note('09:05', 'Asia range, swept.')
  const gold = await plan('10:42', 'Buy the retest.')
  const late = await note('12:00', 'Waiting.')
  await openDayOf(page, accountId, today)
  await expect(page.locator('[data-day-tacks]'), 'no heading and no height on a day with none').toHaveCount(0)

  // Beside the ★, its own box, on every card — a folded day's too.
  await expect(press(page, gold)).toHaveAccessibleName('Tack to the top of the day')
  const [star, tack] = await Promise.all([card(page, gold).locator('[data-card-star]').boundingBox(), press(page, gold).boundingBox()])
  expect(Math.abs((star?.y ?? 0) + (star?.height ?? 0) / 2 - (tack?.y ?? 0) - (tack?.height ?? 0) / 2)).toBeLessThanOrEqual(1)
  expect(tack?.height).toBeLessThanOrEqual((star?.height ?? 0) + 1)

  await press(page, gold).click()
  await expect(press(page, gold)).toHaveAttribute('aria-pressed', 'true')
  await expect(press(page, gold)).toHaveAccessibleName('Remove the tack')
  await press(page, early).click()
  await expectTop(page, [gold, early])
  // A reference, not a card: its time, its kind and the one line that names it — not the folded plan's prices.
  await expect(top(page, gold).locator('[data-day-tack-go]')).toHaveText(/^\s*10:42\s*Plan\s*XAUUSD Long · 0\.16\s*$/)
  await expect(top(page, early).locator('[data-day-tack-go]')).toHaveText(/^\s*09:05\s*Note\s*Asia range, swept\.\s*$/)
  await expect(top(page, gold).locator('[data-plan-prices], article')).toHaveCount(0)
  await expect(page.locator(`[data-card-id="${gold.id}"]`), 'one row of the list per card').toHaveCount(1)
  const [block, list] = await Promise.all([page.locator('[data-day-tacks]').boundingBox(), page.locator('ol:has(> li[data-card-id])').boundingBox()])
  expect((block?.y ?? 0) + (block?.height ?? 0)).toBeLessThanOrEqual(list?.y ?? 0)
  expect(block?.width).toBeCloseTo(list?.width ?? 0, 0)

  // One card, two presses: let go from the top, its own says so; tacked again, both do.
  await top(page, early).locator('[data-day-tack]').click()
  await expectTop(page, [gold])
  await expect(press(page, early)).toHaveAttribute('aria-pressed', 'false')
  await press(page, early).click()
  await expectTop(page, [gold, early])
  await expect(top(page, early).locator('[data-day-tack]')).toHaveAttribute('aria-pressed', 'true')

  await press(page, late).click()
  await expect(toastOf(page, 'card-tack')).toContainText(`Only two cards a day can be tacked — remove one tack first: 10:42 · Plan · ${gold.ref} and 09:05 · Note · ${early.ref}`)
  await expect(press(page, late)).toHaveAttribute('aria-pressed', 'false')
  await expectTop(page, [gold, early])

  // Both day orders: the list turns, the top does not.
  const first = (): Locator => page.locator('ol > li[data-card-id]').first()
  await expect(first()).toHaveAttribute('data-card-id', early.id)
  await page.locator('[data-card-order]').click()
  await expect(first()).toHaveAttribute('data-card-id', late.id)
  await expectTop(page, [gold, early])
  await page.locator('[data-card-order]').click()

  // «فشرده»: the rows of the list hold no press, the top's still let go — and it is the same two.
  await page.locator('[data-density-compact]').click()
  await expect(press(page, gold)).toHaveCount(0)
  await expectTop(page, [gold, early])
  await top(page, gold).locator('[data-day-tack]').click()
  await expectTop(page, [early])
  await page.getByRole('button', { name: 'Fold all', exact: true }).click()
  await expect(press(page, gold)).toHaveAttribute('aria-pressed', 'false')
  await press(page, late).click()
  await expectTop(page, [early, late])

  // A filter that hides them all leaves the top, and a reload keeps it: the journal holds it.
  await page.locator('[data-card-filter]').click()
  await page.locator('[data-filter-starred]').click()
  await expect(page.locator('ol > li[data-card-id]')).toHaveCount(0)
  await expectTop(page, [early, late])
  await page.reload()
  await expectTop(page, [early, late])
})

test('a top row’s press goes to the card — a child under its parent: the filter cleared, unfolded, in view, flashed; and the top does not travel with the day', async ({ page }) => {
  const { accountId, today, note, plan } = await makers(page, 'Tack go')
  const gold = await plan('08:00', 'Buy the retest.')
  const child = await note('08:30', 'A note under the plan.', { under_card_id: gold.id })
  for (let at = 0; at < 14; at += 1) await note(`10:${String(10 + at)}`, `Later ${String(at)}.`)
  const last = await note('12:00', 'The last of the day.')
  await openDayOf(page, accountId, today)
  await press(page, last).click()
  await press(page, child).click()
  await expectTop(page, [last, child])
  await expect(card(page, child), 'still drawn under its parent').toHaveAttribute('data-nest', '1')

  // Not sticky (ruled): at the day's foot the rows are out of view.
  await card(page, last).scrollIntoViewIfNeeded()
  await page.mouse.wheel(0, 4_000)
  await expect(page.locator('[data-day-tacks]')).not.toBeInViewport()
  await page.evaluate(() => { window.scrollTo(0, 0) })

  await page.locator('[data-card-filter]').click()
  await page.locator('[data-filter-starred]').click()
  await expect(card(page, last)).toHaveCount(0)
  await top(page, last).locator('[data-day-tack-go]').click()
  await expect(card(page, last)).toHaveAttribute('data-flash', '')
  await expect(card(page, last)).toBeInViewport()
  await expect(card(page, last).locator('[data-prose]')).toBeVisible()
  await expect(page.locator('[data-card-filter]')).toHaveAttribute('data-card-filter', 'off')
  await expect(page.getByRole('dialog'), 'a press goes to the card, it does not open it to read').toHaveCount(0)

  // By the keyboard, and to the child where it stands.
  await top(page, child).locator('[data-day-tack-go]').focus()
  await page.keyboard.press('Enter')
  await expect(card(page, child)).toBeInViewport()
  await expect(card(page, child).locator('[data-prose]')).toBeVisible()
  await expect(card(page, child)).toHaveAttribute('data-nest', '1')
})

/*
 * Three cases where there was one: five loads of the page in one test ran at 94 % of the time-limit under four shards, and over it
 * once (BATCH 4's gate, 2026-12-02). What a press already holds is made by the route here, not pressed again.
 */
const tacked = async (page: Page, one: Made): Promise<void> => {
  expect((await page.request.put(`/api/cards/${one.id}/day-tack`, { data: { tacked: true } })).status()).toBe(200)
}

test('the bin frees a place and the undo takes it back, or says it could not', async ({ page }) => {
  const { accountId, today, note } = await makers(page, 'Tack bin')
  const [a, b, c] = [await note('09:00', 'First.'), await note('10:00', 'Second.'), await note('11:00', 'Third.')]
  await openDayOf(page, accountId, today)
  const remove = async (one: Made): Promise<void> => {
    await card(page, one).hover()
    await card(page, one).getByRole('button', { name: 'Delete', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete card' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  const undo = page.locator('[data-undo-strip]').getByRole('button', { name: 'Undo' })

  // The first at the top before the second press: two presses 70 ms apart are two saves, and the later can land first
  // (GATE 4a's first gate, 2026-12-26: 237 ms on a new connection against 42 ms).
  await press(page, a).click()
  await expectTop(page, [a])
  await press(page, b).click()
  await expectTop(page, [a, b])
  await remove(a)
  await expectTop(page, [b])
  await undo.click()
  await expectTop(page, [a, b])
  await expect(press(page, a)).toHaveAttribute('aria-pressed', 'true')

  await remove(a)
  await press(page, c).click()
  await expectTop(page, [b, c])
  await undo.click()
  await expect(toastOf(page, 'card-tack')).toContainText('The card is back, but not its tack — two other cards of this day are tacked.')
  await expect(press(page, a)).toHaveAttribute('aria-pressed', 'false')
  await expectTop(page, [b, c])
})

test('another day has its own two: a tack there is no third here', async ({ page }) => {
  const { accountId, today, yesterday, note } = await makers(page, 'Tack days')
  const [b, c] = [await note('10:00', 'Second.'), await note('11:00', 'Third.')]
  const before = await note('09:00', 'Of yesterday.', { day: yesterday })
  await tacked(page, b)
  await tacked(page, c)
  await openDayOf(page, accountId, yesterday)
  await expect(page.locator('[data-day-tacks]')).toHaveCount(0)
  await press(page, before).click()
  await expectTop(page, [before])
  await openDayOf(page, accountId, today)
  await expectTop(page, [b, c])
})

test('back from the day’s own bin, later: the same sentence, and the card without its tack', async ({ page }) => {
  const { accountId, today, note } = await makers(page, 'Tack day bin')
  const [b, c, d] = [await note('10:00', 'Second.'), await note('11:00', 'Third.'), await note('11:30', 'Fourth.')]
  await tacked(page, b)
  await tacked(page, c)
  expect((await page.request.delete(`/api/cards/${b.id}`)).status()).toBe(200)
  await tacked(page, d)
  await openDayOf(page, accountId, today)
  await expectTop(page, [c, d])
  await page.getByRole('region', { name: 'Deleted cards on this day' }).getByRole('button').first().click()
  await page.locator('[data-deleted-card]').getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(toastOf(page, 'card-tack')).toContainText('The card is back, but not its tack')
  await expect(press(page, b)).toHaveAttribute('aria-pressed', 'false')
  await expectTop(page, [c, d])
})
