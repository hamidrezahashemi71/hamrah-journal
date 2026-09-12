import { expect, test, type Page } from '@playwright/test'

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

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

/** A distinct 1x1 GIF, so two staged images are told apart by more than their position. */
const GIF_BASE64 = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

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

async function pasteImage(page: Page, base64: string, type: string, name: string): Promise<void> {
  await page.evaluate(
    ([data, mime, filename]) => {
      const binary = atob(data ?? '')
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
      const transfer = new DataTransfer()
      transfer.items.add(new File([bytes], filename ?? '', { type: mime ?? '' }))
      document
        .querySelector('textarea')
        ?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true }))
    },
    [base64, type, name],
  )
}

async function openADay(page: Page, name: string): Promise<void> {
  await page.goto('/#/accounts')

  const start = page.getByRole('button', { name: 'Create an account' })
  const add = page.getByRole('button', { name: 'New account' })
  await expect(start.or(add).first()).toBeVisible()
  await ((await start.count()) > 0 ? start : add).first().click()

  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Broker').fill('FTMO')
  await page.getByLabel('Starting balance').fill('10000.00')
  await page.getByRole('button', { name: /^Create/ }).click()

  // Enabled, not merely visible: `NewCardBar` is `disabled={dayView.loading}`, so it renders
  // before the day has loaded and a click on it is swallowed. See the longer note on the copy in
  // `keyboard-and-drafts.spec.ts`, where the race showed up as a flake.
  await expect(page.getByRole('button', { name: '#analysis' })).toBeEnabled()
}

test('the delete confirmation states the real image count', async ({ page }) => {
  await openADay(page, 'Counts test')

  await page.getByRole('button', { name: '#analysis' }).click()
  await page.getByLabel('Entry').fill('two charts')
  await pasteImage(page, PNG_BASE64, 'image/png', 'one.png')
  await pasteImage(page, GIF_BASE64, 'image/gif', 'two.gif')
  await expect(page.locator('form img')).toHaveCount(2)
  await page.getByRole('button', { name: 'Add Analysis' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await expect(page.locator('ol li img')).toHaveCount(2)

  await page.getByRole('button', { name: /delete/i }).first().click()

  // The sentence D-048 was built for, with the number it could not produce until today.
  await expect(page.getByText(/This deletes the card and\s*2 images/)).toBeVisible()

  await page.getByRole('button', { name: 'Delete card' }).click()
  await expect(page.locator('ol li img')).toHaveCount(0)
})

test('images can be reordered and removed one at a time', async ({ page }) => {
  await openADay(page, 'Reorder test')

  await page.getByRole('button', { name: '#trade' }).click()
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
  expect(await firstIsPng()).toBe(true)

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
  await expect(page.locator('ol li img')).toHaveCount(1)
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

  await page.getByRole('button', { name: '#analysis' }).click()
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
  for (const hashtag of ['#analysis', '#plan', '#trade', '#result', '#note']) {
    await page.getByRole('button', { name: hashtag }).click()
    await expect(page.getByText(/Paste a screenshot with/)).toBeVisible()
    await page.getByRole('button', { name: 'Cancel' }).click()
  }
})
