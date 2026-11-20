import { expect, test, type Page } from '@playwright/test'

import { GIF_BASE64, openADay, pasteImage, PNG_BASE64 } from './helpers.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **Reordering and removing screenshots by keyboard keeps the keyboard's place** — punch-list B3 (M5),
 * six sessions old when it closed on 12a.
 *
 * Reorder is buttons rather than drag-and-drop precisely so it works by keyboard (day 8). It did, right up
 * to the last press: moving an image to the end made the button just pressed `disabled`, and a disabled
 * button drops focus to `<body>` — mid-dialog, on exactly the press that finishes a reorder. Removing the
 * focused screenshot did the same. Written before the fix and run red against it first.
 */

const control = (page: Page, name: string) => page.getByRole('dialog').getByRole('button', { name, exact: true })

async function aFormWithThreeScreenshots(page: Page, account: string): Promise<void> {
  await openADay(page, account)
  await newCardButton(page, 'ANALYSIS').click()
  await page.getByLabel('Entry').fill('three charts')
  await pasteImage(page, PNG_BASE64, 'image/png', 'one.png')
  await pasteImage(page, GIF_BASE64, 'image/gif', 'two.gif')
  await pasteImage(page, PNG_BASE64, 'image/png', 'three.png')
  await expect(page.locator('form img')).toHaveCount(3)
}

test('moving a screenshot to either end keeps focus on its control, the last press included', async ({ page }) => {
  await aFormWithThreeScreenshots(page, 'Strip focus move')

  await control(page, 'Move screenshot 1 of 3 later').focus()
  await page.keyboard.press('Enter')
  await expect(control(page, 'Move screenshot 2 of 3 later')).toBeFocused()

  await page.keyboard.press('Enter')
  const atTheEnd = control(page, 'Move screenshot 3 of 3 later')
  await expect(atTheEnd, 'the press that reaches the end keeps focus').toBeFocused()
  await expect(atTheEnd).toBeDisabled()

  // One press past the end: nothing moves, and focus stays where the hand is.
  await page.keyboard.press('Enter')
  await expect(atTheEnd).toBeFocused()

  // And back the other way, from the neighbouring control.
  await page.keyboard.press('Shift+Tab')
  await expect(control(page, 'Move screenshot 3 of 3 earlier')).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  const atTheStart = control(page, 'Move screenshot 1 of 3 earlier')
  await expect(atTheStart, 'the press that reaches the start keeps focus').toBeFocused()
  await expect(atTheStart).toBeDisabled()
})

test('removing a screenshot moves focus to a neighbour, and to Add image when none is left', async ({ page }) => {
  await aFormWithThreeScreenshots(page, 'Strip focus remove')

  await control(page, 'Remove screenshot 2 of 3').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('form img')).toHaveCount(2)
  await expect(control(page, 'Remove screenshot 2 of 2'), 'the one that took its place').toBeFocused()

  await page.keyboard.press('Enter')
  await expect(page.locator('form img')).toHaveCount(1)
  await expect(control(page, 'Remove screenshot 1 of 1'), 'the last was removed, so the one before it').toBeFocused()

  await page.keyboard.press('Enter')
  await expect(page.locator('form img')).toHaveCount(0)
  await expect(control(page, 'Add image'), 'nothing left to land on, so the way to add one').toBeFocused()
})
