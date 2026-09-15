import { expect, test, type Page } from '@playwright/test'

import { openADay } from './helpers.ts'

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
  await expect(panel.getByRole('button', { name: '#analysis, shortcut 1' })).toBeVisible()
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
