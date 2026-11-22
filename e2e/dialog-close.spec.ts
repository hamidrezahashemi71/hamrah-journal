import { expect, test } from '@playwright/test'

import { blur, dialogClosed, discardPrompt, openADay } from './helpers.ts'

/**
 * **Every modal closes on Esc and on its ×; one with unsaved edits asks first; a click beside never closes it**
 * (owner's ruling, 2026-10-18, FIELD-1A item 2, D-574). The typed-in cases live beside the forms they guard
 * (`keyboard-and-drafts`, `calculator`, `settings`, `price-alert`); this spec holds the ×'s own promises — where it
 * sits, that it stays in view while the body scrolls — and the confirmations, which lost their backdrop click.
 */

test('a clean form closes on Esc and on × without asking', async ({ page }) => {
  await openADay(page, 'Dialog close clean')

  await blur(page)
  await page.keyboard.press('5')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(discardPrompt(page)).toHaveCount(0)
  await dialogClosed(page)

  await blur(page)
  await page.keyboard.press('5')
  await page.getByRole('dialog').locator('[data-dialog-close]').click()
  await expect(discardPrompt(page)).toHaveCount(0)
  await dialogClosed(page)
})

test('the × sits on the start side of the title and stays in view while the form scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 420 })
  await openADay(page, 'Dialog close sticky')

  await blur(page)
  await page.keyboard.press('2')
  const dialog = page.getByRole('dialog')
  const close = dialog.locator('[data-dialog-close]')
  const title = dialog.getByRole('heading', { level: 2 })
  await expect(close).toHaveAccessibleName('Close')

  // The start side: left of the title in a left-to-right page, right of it in a right-to-left one.
  const rtl = await page.evaluate(() => getComputedStyle(document.documentElement).direction === 'rtl')
  const closeBox = await close.boundingBox()
  const titleBox = await title.boundingBox()
  expect(closeBox, 'the × is drawn').not.toBeNull()
  expect(titleBox, 'the title is drawn').not.toBeNull()
  if (closeBox !== null && titleBox !== null) {
    if (rtl) expect(closeBox.x, 'right of the title').toBeGreaterThanOrEqual(titleBox.x + titleBox.width)
    else expect(closeBox.x + closeBox.width, 'left of the title').toBeLessThanOrEqual(titleBox.x)
  }

  // The plan form is taller than this window: the dialog scrolls, the title goes, the × stays.
  const scrolled = await dialog.evaluate((element) => {
    element.scrollTop = element.scrollHeight
    return element.scrollTop
  })
  expect(scrolled, 'the form really is taller than the window').toBeGreaterThan(0)
  await expect(title).not.toBeInViewport()
  await expect(close).toBeInViewport()
  await close.click()
  await dialogClosed(page)
})

/**
 * **Save, always in reach** (UX-11 item 23, D-1066): a standard modal is its own scroller, and the form's action row
 * sticks to its foot — at the form's top Save is already in view — and, scrolled to the end, the form's last part ends
 * above the row: nothing is hidden under it. At the phone width its two buttons stay on one line.
 */
test('a long form’s Save stays at the dialog’s foot while it scrolls, and the last field ends above it', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 420 })
  await openADay(page, 'Action row sticky')

  await blur(page)
  await page.keyboard.press('2')
  const dialog = page.getByRole('dialog')
  const row = dialog.locator('form [data-action-row]')
  const save = row.locator('button[type="submit"]')
  const [top, room] = await dialog.evaluate((element) => [element.scrollTop, element.scrollHeight - element.clientHeight])
  expect(top).toBe(0)
  expect(room, 'the plan form really is taller than the window').toBeGreaterThan(0)
  await expect(save).toBeInViewport()
  const [box, stuck] = [await dialog.boundingBox(), await row.boundingBox()]
  if (box === null || stuck === null) throw new Error('the dialog or its row is not laid out')
  expect(Math.abs(stuck.y + stuck.height - (box.y + box.height)), 'at the dialog’s foot, inside its 1-px edge').toBeLessThanOrEqual(2)

  await dialog.evaluate((element) => { element.scrollTop = element.scrollHeight })
  const above = row.locator('xpath=preceding-sibling::*[1]')
  const [aboveBox, rowBox] = [await above.boundingBox(), await row.boundingBox()]
  if (aboveBox === null || rowBox === null) throw new Error('the form’s end is not laid out')
  expect(aboveBox.y + aboveBox.height, 'nothing under the row').toBeLessThanOrEqual(rowBox.y + 0.5)
  await expect(save).toBeInViewport()

  // The phone width: Cancel and Save on one line.
  await page.setViewportSize({ width: 390, height: 420 })
  const [cancelBox, saveBox] = [await row.getByRole('button', { name: 'Cancel', exact: true }).boundingBox(), await save.boundingBox()]
  if (cancelBox === null || saveBox === null) throw new Error('a button is not laid out')
  expect(Math.abs(cancelBox.y - saveBox.y), 'one line').toBeLessThanOrEqual(1)
  expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth), 'no sideways scroll in the dialog').toBeLessThanOrEqual(0)
})

test('a standard dialog’s footer is the same row: the calculator’s buttons stay in view while it scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 360 })
  await openADay(page, 'Action row footer')

  await blur(page)
  await page.keyboard.press('c')
  const dialog = page.getByRole('dialog')
  const row = dialog.locator('[data-action-row]')
  await expect(row).toHaveAttribute('data-ground', 'dialog')
  const room = await dialog.evaluate((element) => element.scrollHeight - element.clientHeight)
  expect(room, 'the calculator really is taller than the window').toBeGreaterThan(0)
  for (const button of await row.getByRole('button').all()) await expect(button).toBeInViewport()
})

test('a confirmation closes on Esc and on ×, and a click beside it does nothing', async ({ page }) => {
  await openADay(page, 'Dialog close confirm')

  await blur(page)
  await page.keyboard.press('5')
  await page.getByLabel('Note', { exact: true }).fill('A note to keep')
  await page.keyboard.press('Control+Enter')
  await dialogClosed(page)
  const row = page.locator('ol > li').filter({ hasText: 'A note to keep' })

  await row.getByRole('button', { name: 'Delete', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Delete card' })).toBeVisible()
  await page.mouse.click(5, 5)
  await expect(dialog, 'a click beside a confirmation is not "no" any more').toBeVisible()
  await page.keyboard.press('Escape')
  await expect(discardPrompt(page)).toHaveCount(0)
  await dialogClosed(page)

  await row.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('dialog').locator('[data-dialog-close]').click()
  await dialogClosed(page)
  await expect(row, 'nothing was deleted').toHaveCount(1)
})
