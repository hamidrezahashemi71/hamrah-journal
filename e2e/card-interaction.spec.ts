import { expect, test, type Locator, type Page } from '@playwright/test'

import type { CardImage } from '../shared/schemas/card-image.ts'
import { blur, dialogClosed, GIF_BASE64, openADay, pasteImage, PNG_BASE64, readScreen, storedImagesOfFirstCard } from './helpers.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **The screenshot viewer and click-to-open — one interaction model.** `PHASE2_CARD_INTERACTION_SPEC.md`.
 *
 * Images live inside cards, so the moment the card surface is clickable every click on an image is
 * also a click on the card. These tests are where the two rules meet, plus the three things the spec
 * says go wrong: a card that is a button, a selection that opens the card, and a viewer that shows the
 * thumbnail scaled up.
 */

const BODY = 'London swept the Asia high, then reclaimed it'

/**
 * A fresh day with one #analysis carrying two screenshots, and the image rows the server stored — in
 * the order it stored them, which is the order the card shows them.
 *
 * In the 11d full run the second paste was stored first, and this spec was changed to read names off
 * the rows rather than assume. That was the defect, not a quirk: 11e stores pastes in paste order
 * (D-137, proven by `paste-order.spec.ts`). The rows are still read here, because the viewer is found
 * by their stored names.
 */
async function aCardWithTwoScreenshots(page: Page): Promise<[CardImage, CardImage]> {
  await openADay(page, 'Card interaction')
  await newCardButton(page, 'ANALYSIS').click()
  await page.getByLabel('Entry').fill(BODY)
  await pasteImage(page, PNG_BASE64, 'image/png', 'london-sweep.png')
  await pasteImage(page, GIF_BASE64, 'image/gif', 'reclaim.gif')
  await expect(page.locator('form img')).toHaveCount(2)
  await page.getByRole('button', { name: 'Add Analysis' }).click()
  await dialogClosed(page)
  await expect(page.locator('ol li img')).toHaveCount(2)

  const [first, second] = await storedImagesOfFirstCard(page)
  if (first === undefined || second === undefined) throw new Error('the two screenshots are not on the server')
  expect([first.original_name, second.original_name], 'stored in paste order').toEqual(['london-sweep.png', 'reclaim.gif'])

  // §7: the source assertion below can only fail if a thumbnail exists and is a different file.
  expect(first.thumb_path, 'a thumbnail was stored').not.toBeNull()
  expect(first.thumb_path).not.toBe(first.file_path)
  expect(first.original_name, 'the viewer is found by this name').not.toBeNull()
  expect(second.original_name, 'the viewer is found by this name').not.toBeNull()
  return [first, second]
}

/** The viewer's image, found by the heading the screenshot's own filename gives it. */
const viewerOf = (page: Page, image: CardImage): Locator =>
  page.getByRole('dialog', { name: image.original_name ?? '' }).getByRole('img')
const cardForm = (page: Page): Locator => page.getByRole('dialog', { name: 'Edit analysis' })

test('a click on a screenshot opens the full image in a viewer, and does not open the card', async ({ page }) => {
  const [first] = await aCardWithTwoScreenshots(page)

  await page.getByRole('button', { name: 'Open screenshot 1 of 2' }).click()

  // The original, never the ~400px thumbnail the list renders (the spec's "thumbnail trap").
  await expect(viewerOf(page, first)).toHaveAttribute('src', `/media/${first.file_path}`)
  await expect(page.locator('dialog')).toHaveCount(1)
  await expect(cardForm(page)).toHaveCount(0)
  await expect(readScreen(page)).toHaveCount(0)

  // A click inside the viewer is not a click on the card behind it, although React bubbles it there.
  await viewerOf(page, first).click()
  await expect(cardForm(page)).toHaveCount(0)
  await expect(readScreen(page), 'nor the read screen (READ-1)').toHaveCount(0)
})

test('← and → move within the card, Esc closes, and focus returns to the screenshot that opened it', async ({ page }) => {
  const [first, second] = await aCardWithTwoScreenshots(page)
  await page.getByRole('button', { name: 'Open screenshot 1 of 2' }).click()
  await expect(viewerOf(page, first)).toBeVisible()

  // "Next" is the arrow toward the end edge: → left to right, ← right to left (13a, PHASE3 spec §6). Derived from
  // the document, D-156's way — the first cut pressed → and so asserted left to right without saying so, in a spec
  // that `e2e-rtl` runs too.
  const rtl = (await page.locator('html').getAttribute('dir')) === 'rtl'
  const [next, previous] = rtl ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft']

  await page.keyboard.press(next)
  await expect(viewerOf(page, second)).toHaveAttribute('src', `/media/${second.file_path}`)
  // The last one stays: the arrows stay inside this card, and do not wrap past its end.
  await page.keyboard.press(next)
  await expect(viewerOf(page, second)).toBeVisible()
  await page.keyboard.press(previous)
  await expect(viewerOf(page, first)).toHaveAttribute('src', `/media/${first.file_path}`)

  await page.keyboard.press('Escape')
  await dialogClosed(page)
  await expect(page.getByRole('button', { name: 'Open screenshot 1 of 2' })).toBeFocused()
})

test('a digit pressed over the viewer starts nothing behind it', async ({ page }) => {
  const [first] = await aCardWithTwoScreenshots(page)
  await page.getByRole('button', { name: 'Open screenshot 1 of 2' }).click()
  await expect(viewerOf(page, first)).toBeVisible()

  await page.keyboard.press('1')

  await expect(page.locator('dialog')).toHaveCount(1)
  await expect(viewerOf(page, first)).toBeVisible()
})

test('a click on the card opens it to read — and a click that ends a text selection opens nothing', async ({ page }) => {
  await aCardWithTwoScreenshots(page)
  const box = await page.locator('ol > li').getByText(BODY).boundingBox()
  const hashtag = await page.locator('ol > li [data-card-chip="ANALYSIS"]').boundingBox()
  if (box === null || hashtag === null) throw new Error('the body text or the hashtag is not on screen')

  // Select from the analysis up onto its hashtag, as he does when reading. The drag ends outside the prose
  // on purpose. A click whose press and release land on different elements is dispatched to their common
  // ancestor, the entry, so only the selection check stands between this drag and an opened card. A drag
  // that stays inside the prose would be stopped by `[data-prose]` and prove nothing (D-136). It stops on
  // the hashtag rather than the time: the time comes first in the row, so it stays unselected for the
  // click below.
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(hashtag.x + hashtag.width / 2, hashtag.y + hashtag.height / 2, { steps: 8 })
  await page.mouse.up()

  // Both read in one round trip, which is also the synchronisation point: the click handler runs in the
  // same task as the mouseup, so a card that opened is already in the DOM. The dialog is asserted first —
  // an opened card clears the selection, and the failure should name the defect, not the precondition.
  const after = await page.evaluate(() => ({
    dialogs: document.querySelectorAll('dialog').length,
    selected: window.getSelection()?.toString() ?? '',
  }))
  expect(after.dialogs, 'a click that ended a selection opened something').toBe(0)
  // §7: the drag really selected something, or the line above proves nothing.
  expect(after.selected.length, 'the drag selected text').toBeGreaterThan(0)

  // A plain click elsewhere on the card opens it: pressing down outside the selection collapses it first.
  // (A click back ON the selected words does not collapse it before `click` fires in Chromium, so that
  // click opens nothing either — he is still reading — and the next one opens the card.) It opens to READ
  // since READ-1: the pencil is the way to edit (the keyboard test below).
  await page.locator('ol > li time').first().click()
  await expect(readScreen(page)).toBeVisible()
})

test('a double-click on a word in the body selects it and opens nothing', async ({ page }) => {
  await aCardWithTwoScreenshots(page)
  const words = page.locator('ol > li [data-prose]').getByText(BODY)
  const box = await words.boundingBox()
  if (box === null) throw new Error('the body text is not on screen')

  // On the first word, not the paragraph's centre, which may be empty line past the end of the text.
  await words.dblclick({ position: { x: 12, y: box.height / 2 } })

  // Same order as the selection test: the defect first, then the precondition that makes it mean something.
  const after = await page.evaluate(() => ({
    dialogs: document.querySelectorAll('dialog').length,
    selected: window.getSelection()?.toString().trim() ?? '',
  }))
  expect(after.dialogs, 'a double-click on a word opened the card').toBe(0)
  expect(after.selected, 'the double-click selected the word').toBe('London')

  // The rest of the card is still the opening surface — to read it (READ-1).
  await page.locator('ol > li time').first().click()
  await expect(readScreen(page)).toBeVisible()
})

test('the card opens from the keyboard, and the card surface is never in the tab order', async ({ page }) => {
  await aCardWithTwoScreenshots(page)
  const row = page.locator('ol > li').first()
  const edit = row.getByRole('button', { name: 'Edit' })

  await blur(page)
  for (let press = 0; press < 80; press += 1) {
    await page.keyboard.press('Tab')
    const where = await page.evaluate(() => {
      const active = document.activeElement
      return { onSurface: active?.matches('ol > li, ol > li > article') ?? false, onEdit: active?.getAttribute('aria-label') === 'Edit' } // an icon since UX-6A (D-813): named, no text
    })
    expect(where.onSurface, 'Tab stopped on the card surface').toBe(false)
    if (where.onEdit) break
  }

  await expect(edit).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(cardForm(page)).toBeVisible()
})

test('a row with no balance gives the rail back to its text, and a result keeps it', async ({ page }) => {
  await openADay(page, 'Rail collapse')

  await newCardButton(page, 'NOTE').click()
  await page.getByRole('dialog').getByLabel('Note', { exact: true }).fill('Only words, no balance')
  await page.getByRole('button', { name: 'Add Note' }).click()
  await dialogClosed(page)

  await newCardButton(page, 'RESULT').click()
  await page.getByRole('dialog').getByLabel('Profit', { exact: true }).fill('10.00')
  await page.getByRole('button', { name: 'Add Result' }).click()
  await dialogClosed(page)

  const columns = (kind: 'NOTE' | 'RESULT'): Promise<number> =>
    page
      .locator('ol > li article')
      .filter({ has: page.locator(`[data-card-chip="${kind}"]`) })
      .evaluate((article) => getComputedStyle(article).gridTemplateColumns.split(' ').length)

  expect(await columns('NOTE')).toBe(2)
  expect(await columns('RESULT')).toBe(3)
})
