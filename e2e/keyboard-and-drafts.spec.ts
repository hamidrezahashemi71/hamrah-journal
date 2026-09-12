import { expect, test, type Page } from '@playwright/test'

/**
 * Day 9's two features, in a real browser — because neither can be proven anywhere else.
 *
 * The keyboard map is a window listener plus focus movement, and a draft is `localStorage`
 * surviving a reload. Both are browser facts. Days 7 and 8 each shipped a defect that every unit
 * and integration test passed straight over — a paste handler mounted where the event never
 * reached it (D-053), and an assertion that matched the form it was supposed to be testing the
 * result of (D-060). Both were found by opening the app.
 *
 * So these run against the real server, and they assert the things a person would check by hand.
 */

/** A fresh account, which lands on today's day tab by itself. See the note in `paste.spec.ts`. */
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

  /**
   * **Enabled, not merely visible** — and this is the whole of a flake that failed about one run
   * in three.
   *
   * `NewCardBar` is `disabled={dayView.loading}`, so the picker renders *before* the day it
   * belongs to has arrived. `toBeVisible()` passes against that disabled bar, the test carries on,
   * and then `N` — which moves focus to the first picker button — does nothing, because **a
   * disabled button cannot take focus**. The assertion that followed failed, pointing at the
   * keyboard map, which was working correctly the entire time.
   *
   * The product is deliberately unchanged. Whether pressing `N` during a load should do something
   * better than nothing is a real question and a separate one.
   */
  await expect(page.getByRole('button', { name: '#analysis' })).toBeEnabled()
}

/** Nothing focused, so a bare keypress belongs to the app rather than to a field. */
async function blur(page: Page): Promise<void> {
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur() })
}

/**
 * Wait until the dialog is really gone — **detached**, not merely hidden.
 *
 * `expect(getByRole('dialog')).toBeHidden()` is not the same thing and is the trap here. Closing a
 * native `<dialog>` removes its `open` attribute *synchronously*, which makes the element
 * `display: none` and drops it out of the accessibility tree at once — so the role query goes to
 * zero while React has still not processed the `close` event into `setComposing(null)`.
 *
 * A test that carried on at that point was acting on a page that still considered a dialog open,
 * so the keyboard map correctly ignored the next keypress and the failure looked like a bug in the
 * app. Exactly D-060's shape: an assertion that passes against the wrong thing.
 *
 * `locator('dialog')` is a CSS query, so it counts attached elements whether visible or not, and
 * reaching zero means React has committed the unmount.
 */
async function dialogClosed(page: Page): Promise<void> {
  await expect(page.locator('dialog')).toHaveCount(0)
}

test.describe('the keyboard map', () => {
  /**
   * The digits come from the registry — `1` is the first kind in `CARD_KIND_LIST`, `5` the fifth.
   *
   * **The fifth kind arrived and the map needed no edit** (D-064), which is the property this
   * test exists for. What did change is the digits themselves: `#plan` went in at index 1, so
   * Result moved 3→4 and Note 4→5. That is churn from an ordering choice, not from the keyboard
   * map — the difference matters, and SPEC.md §9's second criterion is measured on it.
   */
  test('1-5 open the right form, and the digits are shown on the picker', async ({ page }) => {
    await openADay(page, 'Keyboard digits')

    // The hint that makes the shortcut discoverable at all.
    await expect(page.getByRole('button', { name: '#analysis, shortcut 1' })).toBeVisible()
    await expect(page.getByRole('button', { name: '#note, shortcut 5' })).toBeVisible()

    await blur(page)
    await page.keyboard.press('4')

    // Kind four is Result — and it is the only form with the two money boxes.
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByLabel('Profit')).toBeVisible()
    await expect(page.getByLabel('Loss')).toBeVisible()

    await page.keyboard.press('Escape')
    await dialogClosed(page)

    await blur(page)
    await page.keyboard.press('1')
    await expect(page.getByLabel('Entry')).toBeVisible()
    await expect(page.getByLabel('Profit')).toHaveCount(0)
  })

  /**
   * **The defect that would make the whole map unusable.**
   *
   * He writes Farsi prose containing digits. If `3` opened a Result card from inside the body
   * textarea, the feature meant to make the journal fast would make it impossible to type in.
   */
  test('digits typed into the body are text, not shortcuts', async ({ page }) => {
    await openADay(page, 'Keyboard typing')

    await page.keyboard.press('Escape')
    await blur(page)
    await page.keyboard.press('5')

    const body = page.getByLabel('Note', { exact: true })
    await body.click()
    await body.type('3 معامله امروز')

    await expect(body).toHaveValue('3 معامله امروز')
    // Exactly one dialog — pressing 3 inside the textarea opened nothing.
    await expect(page.getByRole('dialog')).toHaveCount(1)
  })

  /** `Ctrl+1` belongs to the browser. A journal that swallowed it would be a bad citizen. */
  test('a digit held with Ctrl is not a shortcut', async ({ page }) => {
    await openADay(page, 'Keyboard modifier')

    await blur(page)
    await page.keyboard.press('Control+2')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  /** `N` does not open anything — it moves focus to the picker, where the digits are shown. */
  test('N focuses the new-card picker', async ({ page }) => {
    await openADay(page, 'Keyboard N')

    await blur(page)
    await page.keyboard.press('n')

    await expect(page.getByRole('button', { name: '#analysis, shortcut 1' })).toBeFocused()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    // And from there the keyboard alone can start a card.
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
  })

  /**
   * **`Ctrl+Enter` must work from inside the body textarea**, which is where the caret actually is:
   * he types the note and then saves. This is D-053's lesson applied to a second handler — a
   * listener on the submit button would only fire when the button already had focus, which is
   * exactly when the chord is not needed.
   */
  test('Ctrl+Enter saves from inside the body, and bare Enter does not', async ({ page }) => {
    await openADay(page, 'Keyboard save')

    await blur(page)
    await page.keyboard.press('5')

    const body = page.getByLabel('Note', { exact: true })
    await body.click()
    await body.fill('جلسه لندن')

    // Bare Enter is a newline in a textarea, not a save.
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()

    await page.keyboard.press('ControlOrMeta+Enter')

    await dialogClosed(page)
    await expect(page.getByText('جلسه لندن')).toBeVisible()
  })
})

test.describe('drafts survive a reload', () => {
  /**
   * The feature, end to end: type, reload without saving, get the words back.
   *
   * And — the part that matters more — the notice has to *say* that the screenshot did not come
   * back with them. A draft holds text and field values; staged images are `File` objects and
   * cannot be serialised. Restoring the words of an entry he had already pasted a chart into,
   * silently, is worse than restoring nothing: he finds out after saving.
   */
  test('a reload keeps the text and admits the screenshot it could not keep', async ({ page }) => {
    await openADay(page, 'Draft reload')

    await blur(page)
    await page.keyboard.press('1')

    await page.getByLabel('Entry').fill('XAUUSD روند صعودی')

    await page.evaluate(() => {
      const bytes = Uint8Array.from(
        atob(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        ),
        (character) => character.charCodeAt(0),
      )
      const transfer = new DataTransfer()
      transfer.items.add(new File([bytes], 'chart.png', { type: 'image/png' }))
      document
        .querySelector('textarea')
        ?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true }))
    })
    await expect(page.locator('form img').first()).toBeVisible()

    // Long enough for the debounced write to land.
    await page.waitForTimeout(700)
    await page.reload()

    await blur(page)
    await page.keyboard.press('1')

    await expect(page.getByLabel('Entry')).toHaveValue('XAUUSD روند صعودی')
    await expect(page.getByText(/Restored what you had unsaved/)).toBeVisible()
    await expect(page.getByText(/One screenshot was not saved with this draft/)).toBeVisible()
    // The words came back; the picture did not, and the form said so rather than pretending.
    await expect(page.locator('form img')).toHaveCount(0)
  })

  /** Saved means saved: the draft must not come back and offer to overwrite what is on the server. */
  test('a saved card leaves no draft behind', async ({ page }) => {
    await openADay(page, 'Draft cleared')

    await blur(page)
    await page.keyboard.press('5')
    await page.getByLabel('Note', { exact: true }).fill('بسته شد')
    await page.keyboard.press('ControlOrMeta+Enter')
    await dialogClosed(page)

    await page.reload()
    await blur(page)
    await page.keyboard.press('5')

    await expect(page.getByLabel('Note', { exact: true })).toHaveValue('')
    await expect(page.getByText(/Restored what you had unsaved/)).toHaveCount(0)
  })

  /** An opened-and-abandoned dialog must not leave a draft that greets him with nothing in it. */
  test('opening a form and closing it writes no draft', async ({ page }) => {
    await openADay(page, 'Draft empty')

    await blur(page)
    await page.keyboard.press('2')
    await page.waitForTimeout(700)
    await page.keyboard.press('Escape')

    await page.reload()
    await blur(page)
    await page.keyboard.press('2')

    await expect(page.getByText(/Restored what you had unsaved/)).toHaveCount(0)
  })

  /** A draft for one kind must not be restored into a new card of another. */
  test('a draft does not leak between kinds', async ({ page }) => {
    await openADay(page, 'Draft per kind')

    await blur(page)
    await page.keyboard.press('1')
    await page.getByLabel('Entry').fill('طلا')
    await page.waitForTimeout(700)
    await page.reload()

    await blur(page)
    await page.keyboard.press('5')

    await expect(page.getByLabel('Note', { exact: true })).toHaveValue('')
    await expect(page.getByText(/Restored what you had unsaved/)).toHaveCount(0)
  })
})

test('pasting something that is not an image says so instead of doing nothing', async ({ page }) => {
  await openADay(page, 'Reject non image')

  await blur(page)
  await page.keyboard.press('1')

  await page.evaluate(() => {
    const transfer = new DataTransfer()
    transfer.items.add(new File(['%PDF-1.4'], 'statement.pdf', { type: 'application/pdf' }))
    document
      .querySelector('textarea')
      ?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true }))
  })

  await expect(page.getByText(/That was not an image/)).toBeVisible()
  await expect(page.locator('form img')).toHaveCount(0)
})
