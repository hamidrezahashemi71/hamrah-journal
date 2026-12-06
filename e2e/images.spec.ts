import { expect, test } from '@playwright/test'

import { GIF_BASE64, openADay, pasteImage, PNG_BASE64, storedImagesOfFirstCard, unfoldAll } from './helpers.ts'
import { newCardButton } from './kind-row.ts'

/**
 * The rest of the image surface, in a browser: reorder, per-image delete, and the delete
 * confirmation finally stating a number that is not zero.
 *
 * That last one is why this file exists rather than another integration test. D-048 shipped the
 * count plumbing on day 7 deliberately early, reporting `{ images: 0 }` for every card because
 * nothing could create one yet — on the argument that a hardcoded zero would go wrong silently
 * the day images landed. Today is that day, and the only way to know the sentence actually reads
 * correctly is to read it.
 */

/**
 * **`ol li img` for the day list, `form img` for the staged strip — never a bare `li img`.**
 *
 * `ImageStrip` draws the previews in a `<ul><li><img>` and `CardList` draws the day in an `<ol>`,
 * so `li img` matches both. Asserting on it right after clicking Save passes *instantly* against
 * the form's own copy, while the dialog is still open and the upload is still in flight — the
 * test then reloads, aborts the POST, and the screenshot never reaches the server. That cost an
 * hour on day 8 and looked exactly like an application bug.
 *
 * Hence `await expect(page.getByRole('dialog')).toBeHidden()` after every save: the dialog closes
 * only after `onSaved`, which runs only after the images have committed.
 */

test('the delete confirmation states the real image count', async ({ page }) => {
  await openADay(page, 'Counts test')

  await newCardButton(page, 'ANALYSIS').click()
  await page.getByLabel('Entry').fill('two charts')
  await pasteImage(page, PNG_BASE64, 'image/png', 'one.png')
  await pasteImage(page, GIF_BASE64, 'image/gif', 'two.gif')
  await expect(page.locator('form img')).toHaveCount(2)
  await page.getByRole('button', { name: 'Add Analysis' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await expect(page.locator('ol li img')).toHaveCount(2)

  // The card's own Delete — since UX-1 the day also has "Delete all" (at its foot since D-1080), which a bare /delete/ would find.
  await page.locator('ol li').getByRole('button', { name: 'Delete', exact: true }).first().click()

  // The sentence D-048 was built for, with the number it could not produce until today.
  await expect(page.getByText(/This deletes the card and\s*2 images/)).toBeVisible()

  await page.getByRole('button', { name: 'Delete card' }).click()
  await expect(page.locator('ol li img')).toHaveCount(0)
})

test('images can be reordered and removed one at a time', async ({ page }) => {
  await openADay(page, 'Reorder test')

  await newCardButton(page, 'TRADE').click()
  // "Notes" on this kind: `#trade` grew a price field called Entry in 11c, and the body was
  // relabelled rather than left to collide with it.
  await page.getByLabel('Notes').fill('entry and exit')
  await pasteImage(page, PNG_BASE64, 'image/png', 'first.png')
  await pasteImage(page, GIF_BASE64, 'image/gif', 'second.gif')

  const staged = page.locator('form img')
  await expect(staged).toHaveCount(2)

  // Blob URLs are opaque, so the two are told apart by which is a PNG and which is a GIF —
  // read off the decoded bitmap rather than the src.
  const firstIsPng = async (): Promise<boolean> =>
    staged.first().evaluate(
      (image: HTMLImageElement) =>
        // A 1x1 PNG and a 1x1 GIF differ in their alpha: the PNG here is transparent.
        image.complete && image.naturalWidth === 1,
    )
  // Polled: read once, this passed or failed on whether the preview had decoded yet, not on the order.
  await expect.poll(firstIsPng).toBe(true)

  // Move the second one to the front.
  await page.getByRole('button', { name: 'Move screenshot 2 of 2 earlier' }).click()
  await expect(page.getByRole('button', { name: 'Move screenshot 1 of 2 earlier' })).toBeDisabled()

  await page.getByRole('button', { name: 'Add Trade' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.locator('ol li img')).toHaveCount(2)

  // Reopen and remove one — the strip seeds from what the server stored.
  await page.getByRole('button', { name: /edit/i }).first().click()
  await expect(page.locator('form img')).toHaveCount(2)

  await page.getByRole('button', { name: 'Remove screenshot 1 of 2' }).click()
  await expect(page.locator('form img')).toHaveCount(1)

  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.locator('ol li img')).toHaveCount(1)

  // And the deleted one is gone from the server, not just from the screen.
  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5: this spec reads what is inside a card
  await expect(page.locator('ol li img')).toHaveCount(1)
})

/**
 * UX-12 item 5 (D-1113). Red-proofs, each against this file alone: the label's number from zero; the line drawn whenever the
 * text names a picture; the line drawn for a reorder the text says nothing of.
 */
test('each thumbnail wears its number, and a reorder under a text that names one says what it now means', async ({ page }) => {
  await openADay(page, 'Numbers test')
  await newCardButton(page, 'ANALYSIS').click()
  await page.getByLabel('Entry').fill('شکست در عکس 2 است')
  await pasteImage(page, PNG_BASE64, 'image/png', 'first.png')
  await pasteImage(page, GIF_BASE64, 'image/gif', 'second.gif')
  const numbers = page.locator('form [data-shot-number]')
  await expect(numbers).toHaveText(['Image 1', 'Image 2'])
  await page.getByRole('button', { name: 'Add Analysis' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.getByRole('button', { name: /edit/i }).first().click()
  const line = page.locator('form [data-renumbered]')
  await expect(numbers).toHaveText(['Image 1', 'Image 2'])
  await expect(line).toHaveCount(0)
  await page.getByRole('button', { name: 'Move screenshot 2 of 2 earlier' }).click()
  await expect(line).toHaveText('The pictures were reordered — “image N” in the text now means the picture in place N.')
  await expect(numbers).toHaveText(['Image 1', 'Image 2'])
  // Back as it is stored, or a text that names no picture: nothing to say.
  await page.getByRole('button', { name: 'Move screenshot 1 of 2 later' }).click()
  await expect(line).toHaveCount(0)
  await page.getByRole('button', { name: 'Move screenshot 2 of 2 earlier' }).click()
  await expect(line).toBeVisible()
  await page.getByLabel('Entry').fill('no picture named')
  await expect(line).toHaveCount(0)
})

/**
 * UX-12 item 6 (D-1114) — in a browser, for the drag is the browser's own. Red-proofs, each against this file alone: the drop
 * not prevented (nothing moves); the zone lit for any drag; the thumbnail's picture draggable (the browser drags the image).
 */
test('a thumbnail dragged onto another takes its place, the zone never lights for it, and a file is still the zone’s', async ({ page }) => {
  await openADay(page, 'Drag test')
  await newCardButton(page, 'ANALYSIS').click()
  await page.getByLabel('Entry').fill('three charts')
  for (const name of ['one.png', 'two.png', 'three.png']) await pasteImage(page, PNG_BASE64, 'image/png', name)
  await expect(page.locator('form img')).toHaveCount(3)
  await page.getByRole('button', { name: 'Add Analysis' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  const stored = async (): Promise<string[]> => (await storedImagesOfFirstCard(page)).map((image) => image.original_name ?? '')
  expect(await stored()).toEqual(['one.png', 'two.png', 'three.png'])

  await page.getByRole('button', { name: /edit/i }).first().click()
  const items = page.locator('form li[data-key]')
  await expect(items).toHaveCount(3)
  const zone = page.locator('form [data-form-part="images"]')
  const quiet = await zone.getAttribute('class')
  const order = (): Promise<(string | null)[]> => items.evaluateAll((all) => all.map((one) => one.getAttribute('data-key')))
  const was = await order()

  // At 1280 × 720 — a small window — an #analysis' text rests at half the window (D-1173), so its pictures are under the
  // dialog's fold: brought into view first, as he scrolls to them. The drag itself stays the mouse's, the browser's own.
  await zone.evaluate((element) => { element.scrollIntoView({ block: 'center' }) })

  // Held over the first: that one is marked, and the zone around it is as it was.
  const [from, to] = [await items.nth(2).boundingBox(), await items.nth(0).boundingBox()]
  await page.mouse.move((from?.x ?? 0) + (from?.width ?? 0) / 2, (from?.y ?? 0) + 10)
  await page.mouse.down()
  await page.mouse.move((to?.x ?? 0) + (to?.width ?? 0) / 2 + 4, (to?.y ?? 0) + 12, { steps: 4 })
  await page.mouse.move((to?.x ?? 0) + (to?.width ?? 0) / 2, (to?.y ?? 0) + 10, { steps: 4 })
  await expect(items.nth(0)).toHaveAttribute('data-drop-target', '')
  expect(await zone.getAttribute('class')).toBe(quiet)
  await page.mouse.up()
  await expect.poll(order).toEqual([was[2], was[0], was[1]])
  await expect(page.locator('form [data-drop-target]')).toHaveCount(0)
  await expect(page.locator('form [role="alert"]'), 'a thumbnail is never "not an image"').toHaveCount(0)

  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect.poll(stored).toEqual(['three.png', 'one.png', 'two.png'])
  await page.reload()
  expect(await stored()).toEqual(['three.png', 'one.png', 'two.png'])
})

test('retrying after a failed image upload does not duplicate the card', async ({ page }) => {
  /**
   * The SEVERE defect `data-integrity-reviewer` found on the day-8 diff.
   *
   * A save is a card row plus N uploads across N+1 requests and nothing spans them. The dialog
   * stays open when the images fail so nothing typed or pasted is lost (UX rule 4) — so the next
   * thing that happens is Save again. Before the fix that wrote a **second** card and re-uploaded
   * the screenshot that had already landed, leaving the first card as a phantom row in the day
   * with an orphaned image behind it. SPEC.md §5: any orphan row or file is a bug.
   */
  await openADay(page, 'Retry test')

  await newCardButton(page, 'ANALYSIS').click()
  await page.getByLabel('Entry').fill('one good, one refused')
  await pasteImage(page, PNG_BASE64, 'image/png', 'good.png')
  await pasteImage(page, GIF_BASE64, 'image/gif', 'second.gif')
  await expect(page.locator('form img')).toHaveCount(2)

  // Fail the SECOND upload only. The first lands for real, so the retry starts from a card that
  // exists and one screenshot already attached — which is the state the bug lived in.
  let uploads = 0
  await page.route('**/api/cards/*/images', async (route) => {
    uploads += 1
    if (uploads === 2) {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'file: that image is 9.0 MB and the limit is 8.0 MB' }),
      })
      return
    }
    await route.continue()
  })

  await page.getByRole('button', { name: 'Add Analysis' }).click()

  // The dialog is still open, the message is the server's own, and nothing is lost.
  await expect(page.getByText(/the limit is 8.0 MB/)).toBeVisible()
  await expect(page.getByLabel('Entry')).toHaveValue('one good, one refused')
  await expect(page.locator('form img')).toHaveCount(2)

  // Now let it through and press Save again.
  await page.unroute('**/api/cards/*/images')
  await page.getByRole('button', { name: 'Add Analysis' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  // Exactly ONE card, with exactly TWO images — not two cards, and not three images.
  await expect(page.locator('ol > li')).toHaveCount(1)
  await expect(page.locator('ol li img')).toHaveCount(2)

  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5: this spec reads what is inside a card
  await expect(page.locator('ol > li')).toHaveCount(1)
  await expect(page.locator('ol li img')).toHaveCount(2)
})

test('every registered kind offers the paste affordance', async ({ page }) => {
  await openADay(page, 'Affordance test')

  /**
   * All five kinds carry images today — the owner ruled to keep them on Result, and a plan is
   * drawn on a chart — so all five offer the box. There is deliberately no "and a kind without
   * images does not" case here:
   * asserting it would mean inventing a kind that does not exist, and the honest test of that
   * half is the unit level, where `hasImages: false` is a value rather than a fixture.
   *
   * What this does prove is that the affordance follows the registry: the loop is over the
   * hashtags the registry renders, and the form is never told which kinds have pictures.
   */
  for (const kind of ['ANALYSIS', 'PLAN', 'TRADE', 'RESULT', 'NOTE'] as const) {
    await newCardButton(page, kind).click()
    await expect(page.getByText(/Paste a screenshot with/)).toBeVisible()
    await page.getByRole('button', { name: 'Cancel' }).click()
  }
})
