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
