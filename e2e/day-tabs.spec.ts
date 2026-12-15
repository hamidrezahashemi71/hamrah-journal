import { expect, test, type Page } from '@playwright/test'

import { accountByApi, openDayOf } from './account-api.ts'
import { openADay } from './helpers.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **The day strip is a real tablist** — punch-list B1 (M2 + M3), six sessions old when it closed on 12a.
 *
 * Day 10's review called it "currently broken, not merely imperfect": an arrow changed the selected day
 * but left focus on the tab it came from — now `tabIndex={-1}`, announced as nothing — there was no
 * `Home`/`End`, and a screen-reader user heard "tab, 1 of 30, selected" with no panel it controlled.
 *
 * There was no test of any of it, which is how it survived six sessions. These were written before the
 * Radix swap and run red against the hand-rolled strip first.
 *
 * ## Which arrow is "next" is read off the page, never assumed (12b, D-156)
 *
 * The strip follows the document's direction: in a right-to-left page day 1 sits at the right, and `←` is
 * the next day. The first cut pressed `→` for "next" and so asserted left-to-right without saying so; the
 * whole suite run in RTL (D-146) failed it for being correct. The keys are derived from `<html dir>` here
 * rather than swapped, so the spec is right in both of the projects it runs in and states which is which.
 */

const strip = (page: Page) => page.getByRole('tablist', { name: 'Days' })
const tabs = (page: Page) => strip(page).getByRole('tab')

/** The arrow that moves to the next day and the one that moves back, in the direction the page runs. */
async function arrows(page: Page): Promise<{ next: string; previous: string }> {
  const rtl = (await page.locator('html').getAttribute('dir')) === 'rtl'
  return rtl ? { next: 'ArrowLeft', previous: 'ArrowRight' } : { next: 'ArrowRight', previous: 'ArrowLeft' }
}

async function isSelectedAndFocused(page: Page, index: number | 'last'): Promise<void> {
  const tab = index === 'last' ? tabs(page).last() : tabs(page).nth(index)
  await expect(tab).toHaveAttribute('aria-selected', 'true')
  await expect(tab).toBeFocused()
}

/**
 * **Let a key's move land before asserting that nothing moved** (12b, D-156).
 *
 * The strip does not move focus inside the keydown: the move arrives after it (Radix's roving focus
 * defers it to a timer), and the selection follows the route after that. So straight after an arrow
 * press, focus and selection are still where they were — and "the last day is still selected and
 * focused" passes whether the strip stayed put or is about to wrap. A probe on 12b gave the strip
 * `loop` and watched exactly that: pressed at day 30, both were still on 30 at once, and on 1 Sep a
 * moment later.
 *
 * A zero-delay timer queued now runs after the one the keydown queued, so once it has run the move — if
 * there was one — has landed, and `toBeFocused` sees it. Positive assertions need none of this: they poll
 * until the move arrives.
 */
async function settled(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => { setTimeout(resolve, 0) }))
}

test('an arrow moves focus and the selection together', async ({ page }) => {
  await openADay(page, 'Tabs arrows')
  const { next, previous } = await arrows(page)
  await tabs(page).first().click()
  await isSelectedAndFocused(page, 0)

  await page.keyboard.press(next)
  await isSelectedAndFocused(page, 1)

  await page.keyboard.press(previous)
  await isSelectedAndFocused(page, 0)
})

test('Home and End jump to the first and last day', async ({ page }) => {
  await openADay(page, 'Tabs home end')
  await tabs(page).nth(2).click()
  await isSelectedAndFocused(page, 2)

  await page.keyboard.press('End')
  await isSelectedAndFocused(page, 'last')

  await page.keyboard.press('Home')
  await isSelectedAndFocused(page, 0)
})

/**
 * The strip clamps at the month's edges, as it always has — the last day does not wrap to the first.
 *
 * **Each end press is `settled` before the assertion** (12b, D-156). Without it this case passed with the
 * strip given `loop`, in both directions: the check ran before the wrap landed. It had been passing that
 * way since 12a, so it had never been able to fail on the thing it names.
 */
test('the arrows stop at either end of the month', async ({ page }) => {
  await openADay(page, 'Tabs ends')
  const { next, previous } = await arrows(page)
  // Each click's navigation is waited for before the key: pressed at once, the old strip moved from the
  // day still selected in its last render — today — and the case failed for a reason it is not about.
  await tabs(page).last().click()
  await isSelectedAndFocused(page, 'last')
  await page.keyboard.press(next)
  await settled(page)
  await isSelectedAndFocused(page, 'last')

  await tabs(page).first().click()
  await isSelectedAndFocused(page, 0)
  await page.keyboard.press(previous)
  await settled(page)
  await isSelectedAndFocused(page, 0)
})

test('the selected day controls a panel labelled by its tab', async ({ page }) => {
  await openADay(page, 'Tabs panel')

  const selected = strip(page).getByRole('tab', { selected: true })
  const panelId = await selected.getAttribute('aria-controls')
  expect(panelId, 'the selected tab names the panel it controls').toBeTruthy()

  const panel = page.locator(`[id="${String(panelId)}"]`)
  await expect(panel).toHaveAttribute('role', 'tabpanel')
  await expect(panel).toHaveAttribute('aria-labelledby', String(await selected.getAttribute('id')))
  // And it really is the day: the picker for that day's next card is inside it.
  await expect(panel.getByRole('button', { name: 'Analysis, shortcut 1' })).toBeVisible()
})

test('the strip is one tab stop, and a digit pressed on a tab still opens its kind', async ({ page }) => {
  await openADay(page, 'Tabs digits')
  await tabs(page).first().click()
  await isSelectedAndFocused(page, 0)

  // One stop: Tab leaves the strip rather than walking thirty days.
  await page.keyboard.press('Tab')
  await expect(page.locator(':focus')).not.toHaveAttribute('role', 'tab')

  // `useCardKeymap` listens on the window; the tablist must not swallow the digit on its way there.
  await tabs(page).first().focus()
  await page.keyboard.press('1')
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByLabel('Entry')).toBeVisible()
})

/**
 * **A day's money on its tab** (FIELD-1A item 1, D-573): no card count beside the number any more; the tooltip is the
 * date in both calendars and the trades that closed on it; a day with a closed trade is tinted by its net — faint
 * profit or faint loss — and a day with none has no tint at all. The net is the day header's own (`month-tally.test.ts`).
 */
test.describe('a day tab tinted by its net', () => {
  const tab = (page: Page, label: string) => strip(page).getByRole('tab', { name: new RegExp(`^${label},`) })
  const background = (target: ReturnType<typeof tab>) => target.evaluate((element) => getComputedStyle(element).backgroundColor)

  test('a profit day, a loss day and a day with no closed trade', async ({ page }) => {
    const accountId = await accountByApi(page, 'Tab tint', { risk_pct_max_bp: null, rr_min_hundredths: null })
    await postCard(page, { account_id: accountId, kind: 'RESULT', day: '2026-09-03', profit_minor: 5_000, loss_minor: 0 })
    await postCard(page, { account_id: accountId, kind: 'RESULT', day: '2026-09-03', profit_minor: 0, loss_minor: 1_000 })
    await postCard(page, { account_id: accountId, kind: 'RESULT', day: '2026-09-04', profit_minor: 0, loss_minor: 2_000 })
    // A Tuesday: a weekend day is grey of its own (FIELD-2), and this one is about the money tint alone.
    await postCard(page, { account_id: accountId, kind: 'NOTE', day: '2026-09-08', body: 'No trade today' })
    await openDayOf(page, accountId, '2026-09-10')

    const profit = tab(page, '3 Sep')
    const loss = tab(page, '4 Sep')
    const quiet = tab(page, '8 Sep')
    await expect(profit).toHaveAttribute('data-day-net', 'profit')
    await expect(loss).toHaveAttribute('data-day-net', 'loss')
    await expect(quiet).not.toHaveAttribute('data-day-net', /.+/)

    // The count beside the cell's text is gone: two results and one note, and each tab reads its weekday alone — its date
    // is the accessible name it was found by, and its tooltip (UX-14 item 1, D-1198). 3 Sep 2026 a Thursday, 8 Sep a Tuesday.
    await expect(profit).toHaveText('Th')
    await expect(quiet).toHaveText('Tu')

    await expect(profit).toHaveAttribute('title', /^3 Sep \(\d+ \S+\) · 2 trades$/)
    await expect(loss).toHaveAttribute('title', /^4 Sep \(.+\) · 1 trade$/)
    await expect(quiet).toHaveAttribute('title', /^8 Sep \(.+\) · No trades$/)

    const tints = { profit: await background(profit), loss: await background(loss), quiet: await background(quiet) }
    expect(tints.quiet, 'no closed trade, no tint').toBe('rgba(0, 0, 0, 0)')
    expect(tints.profit).not.toBe(tints.quiet)
    expect(tints.loss).not.toBe(tints.quiet)
    expect(tints.profit).not.toBe(tints.loss)
  })

  test('today, selected, keeps the selected look over its tint', async ({ page }) => {
    // A weekday, pinned: on a Saturday or Sunday the tab's title gains «Market closed» (FIELD-2), and this test is about
    // the tint — it went red on the first weekend gate it met (2026-10-24, SIM-2a), whatever the tree.
    await page.clock.install({ time: new Date('2026-10-21T11:30:00Z') })
    const today = '2026-10-21'
    const accountId = await accountByApi(page, 'Tab tint today', { risk_pct_max_bp: null, rr_min_hundredths: null })
    await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 5_000, loss_minor: 0 })
    await openDayOf(page, accountId, today)

    // The only day with a trade on it, so its name finds it whichever day is selected.
    const todayTab = strip(page).getByRole('tab', { name: /, 1 trade$/ })
    await expect(todayTab).toHaveAttribute('aria-selected', 'true')
    await expect(todayTab).toHaveAttribute('data-day-net', 'profit')
    await expect(todayTab).toHaveAttribute('title', /· 1 trade$/)
    const selectedTinted = await background(todayTab)

    // Another day of the month, blank: selected, it shows the plain selected look — the same as today's just now.
    const other = strip(page).getByRole('tab').nth(today.endsWith('-01') ? 1 : 0)
    await other.click()
    await expect(other).toHaveAttribute('aria-selected', 'true')
    // Polled: the tab eases its background in (`--motion-fast`), and a read mid-way is neither colour.
    await expect.poll(() => background(other), { message: 'selection wins over the tint' }).toBe(selectedTinted)
    // And today, no longer selected, shows its tint.
    await expect(todayTab).toHaveAttribute('aria-selected', 'false')
    await expect.poll(() => background(todayTab)).not.toBe(selectedTinted)
  })
})

/**
 * **Saturday and Sunday are market-closed days** (FIELD-2 item 2, D-631): a muted grey ground and «بازار بسته» in the
 * tooltip, by the tab's own date. A trade that closed on one keeps its net's colour; the selected look wins over the grey;
 * and the day is still reached like any other. September 2026: the 5th and 12th are Saturdays, the 6th a Sunday.
 */
test('a weekend day is grey and says the market is closed — a trade’s colour wins, and it is still reachable', async ({ page }) => {
  const accountId = await accountByApi(page, 'Tab weekend', { risk_pct_max_bp: null, rr_min_hundredths: null })
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: '2026-09-04', profit_minor: 5_000, loss_minor: 0 })
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: '2026-09-12', profit_minor: 5_000, loss_minor: 0 })
  await openDayOf(page, accountId, '2026-09-10')
  await expect(strip(page)).toHaveAttribute('aria-busy', 'false')

  const tab = (label: string) => strip(page).getByRole('tab', { name: new RegExp(`^${label},`) })
  // Read once the tab has eased into its colour (`--motion-fast`): the counts arrive after the first paint, and a read
  // mid-way is neither colour.
  const background = (target: ReturnType<typeof tab>) => target.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished))
    return getComputedStyle(element).backgroundColor
  })
  const [saturday, sunday, tuesday, tradedSaturday, friday] = [tab('5 Sep'), tab('6 Sep'), tab('8 Sep'), tab('12 Sep'), tab('4 Sep')]

  await expect(saturday).toHaveAttribute('title', /^5 Sep \(.+\) · No trades\nMarket closed$/)
  await expect(sunday).toHaveAttribute('data-market-closed', '')
  await expect(tuesday).not.toHaveAttribute('data-market-closed')
  await expect(tuesday).toHaveAttribute('title', /^8 Sep \(.+\) · No trades$/)

  const grounds = { off: await background(saturday), sunday: await background(sunday), plain: await background(tuesday) }
  expect(grounds.plain, 'a weekday with nothing on it has no ground').toBe('rgba(0, 0, 0, 0)')
  expect(grounds.off, 'a weekend day is grey').not.toBe(grounds.plain)
  expect(grounds.sunday).toBe(grounds.off)

  // A trade closed on a Saturday: its net's colour, the same as a Friday's profit — and the tooltip still says closed.
  await expect(tradedSaturday).toHaveAttribute('data-day-net', 'profit')
  await expect(tradedSaturday).toHaveAttribute('title', /· 1 trade\nMarket closed$/)
  expect(await background(tradedSaturday)).toBe(await background(friday))

  // Still a day to reach: selected, it wears the selected look, the same as a weekday's.
  await tuesday.click()
  await expect(tuesday).toHaveAttribute('aria-selected', 'true')
  const selected = await background(tuesday)
  expect(selected).not.toBe(grounds.plain)
  await sunday.click()
  await expect(sunday).toHaveAttribute('aria-selected', 'true')
  expect(await background(sunday), 'selection wins over the grey').toBe(selected)
})

/**
 * **A cell says its weekday, and a Monday stands a little apart** (UX-14 item 1, his ruling of 2026-12-07 15:45, Q1 = A and
 * Q2 = A; D-1198): the date stays the tab's accessible name and its tooltip. August 2026: the 1st a Saturday, so the 10th is
 * a Monday inside the first row of sixteen and the 17th the first cell of the second. The gap before the 10th is wider than
 * the one after it; the 17th stands in line with the 1st, no gap pushed in. Measured as the room between two boxes, so it
 * reads the same in both directions.
 */
test('each cell says its weekday; a Monday stands a little apart, never out of its row’s line', async ({ page }) => {
  const accountId = await accountByApi(page, 'Tab weekdays', { risk_pct_max_bp: null, rr_min_hundredths: null })
  await openDayOf(page, accountId, '2026-08-12')
  const tab = (label: string) => strip(page).getByRole('tab', { name: new RegExp(`^${label},`) })
  await expect(tab('1 Aug')).toHaveText('Sa')
  await expect(tab('10 Aug')).toHaveText('Mo')
  await expect(tab('10 Aug')).toHaveAttribute('data-opens-week', '')
  await expect(tab('11 Aug')).not.toHaveAttribute('data-opens-week')
  await expect(tab('17 Aug')).toHaveText('Mo')
  await expect(tab('17 Aug')).not.toHaveAttribute('data-opens-week')
  await expect(tab('10 Aug'), 'the date in both calendars, in its tooltip').toHaveAttribute('title', /^10 Aug \(.+\) · No trades/)

  type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  const box = async (label: string): Promise<Box> => {
    const found = await tab(label).boundingBox()
    expect(found, `${label} is laid out`).not.toBeNull()
    return found ?? { x: Number.NaN, y: Number.NaN, width: Number.NaN, height: Number.NaN }
  }
  /** The room between two cells of one row, whichever is on the left. */
  const room = (one: Box, two: Box): number => Math.max(one.x, two.x) - Math.min(one.x + one.width, two.x + two.width)
  const [sunday, monday, tuesday] = [await box('9 Aug'), await box('10 Aug'), await box('11 Aug')]
  expect(room(sunday, monday), 'more room before a Monday than after it').toBeGreaterThan(room(monday, tuesday) + 2)
  const [first, rowStart] = [await box('1 Aug'), await box('17 Aug')]
  expect(rowStart.y, 'the 17th begins the second row').toBeGreaterThan(first.y + first.height / 2)
  expect(Math.abs(rowStart.x - first.x), 'the second row’s first cell in line with the first row’s').toBeLessThan(1)
  expect(Math.abs(rowStart.width - first.width)).toBeLessThan(1)
})

/**
 * **Today's weekday breathes, and under reduced motion today is the rule beneath it** (FIELD-3 item 3, D-639; the cell's
 * text is its weekday since UX-14 item 1, D-1198): opacity alone, 3 s, ease-in-out — the tab draws no rule while it
 * pulses; with motion reduced the text is still and the inset rule is back. The keyframes' name is CSS-module scoped, so
 * it is matched, not compared.
 */
test('today’s weekday pulses in opacity — and is the still underline under reduced motion', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Tab pulse', { risk_pct_max_bp: null, rr_min_hundredths: null })
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 5_000, loss_minor: 0 })
  const todayTab = strip(page).getByRole('tab', { name: /, 1 trade$/ })
  const look = () => todayTab.evaluate((tab) => {
    const text = getComputedStyle(tab.querySelector('[data-weekday]') ?? tab)
    return { name: text.animationName, duration: text.animationDuration, easing: text.animationTimingFunction, shadow: getComputedStyle(tab).boxShadow }
  })

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await openDayOf(page, accountId, today)
  const moving = await look()
  expect(moving.name).toMatch(/today-pulse/)
  expect(moving).toMatchObject({ duration: '3s', easing: 'ease-in-out', shadow: 'none' })
  // Selected and profitable as before: opacity is all the pulse changes.
  await expect(todayTab).toHaveAttribute('aria-selected', 'true')
  await expect(todayTab).toHaveAttribute('data-day-net', 'profit')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  const still = await look()
  expect(still.name).toBe('none')
  expect(still.shadow).toMatch(/inset/)
})
