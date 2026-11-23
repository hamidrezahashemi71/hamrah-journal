import { expect, test, type Page } from '@playwright/test'

import { noteValue, openADay, unfoldAll } from './helpers.ts'
import { newCardButton } from './kind-row.ts'

/**
 * The claim the whole app rests on: `Ctrl+V` puts a screenshot into a card, in one motion.
 *
 * SPEC.md §8 — "Day 8 is the day the app beats Telegram" — and this is what that sentence means
 * concretely. Everything else built so far is table stakes Telegram already does. So this runs in
 * a real browser against the real server, because a paste is a browser event and no unit test can
 * tell you whether the clipboard reached the card.
 *
 * The second test is the other half of the same handler and is just as important: pasting *text*
 * into the body must still paste text. A handler that took every paste would break the thing the
 * journal is mostly for while looking like it worked.
 */

/** A 1x1 PNG, as bytes the page can build a real `File` from. */
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

/**
 * Paste an image the way the browser does it.
 *
 * A real `ClipboardEvent` carrying a real `File` on its `DataTransfer`, dispatched at the element
 * under test. `page.keyboard.press('Control+V')` cannot be used: Playwright cannot put an image on
 * the OS clipboard, so it would deliver an empty paste and the test would pass by doing nothing.
 */
async function pasteImage(page: Page, selector: string): Promise<void> {
  await page.evaluate(
    ([target, base64]) => {
      const binary = atob(base64 ?? '')
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
      const file = new File([bytes], 'tradingview.png', { type: 'image/png' })

      const transfer = new DataTransfer()
      transfer.items.add(file)

      document
        .querySelector(target ?? '')
        ?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true }))
    },
    [selector, PNG_BASE64],
  )
}

test('a pasted screenshot lands in a card and survives a reload', async ({ page }) => {
  await openADay(page, 'Paste test')

  await newCardButton(page, 'ANALYSIS').click()

  const body = page.getByLabel('Entry')
  await body.fill('EURUSD رنج شده، منتظر شکست')

  // Dispatched at the textarea, on purpose: that is where the caret is when he pastes a chart
  // after typing the note, and it is the case a handler mounted on the image box would miss.
  await pasteImage(page, 'textarea')

  // The thumbnail is in the strip before anything has been saved: the paste is what put it there.
  await expect(page.locator('form img').first()).toBeVisible()

  await page.getByRole('button', { name: 'Add Analysis' }).click()

  // Wait for the dialog to actually close before looking at the day.
  //
  // `li img` alone will NOT do here: `ImageStrip` draws the staged previews in a `<ul><li>`, so
  // while the dialog is open that selector matches the form's own copy and every assertion below
  // passes without the server having been involved at all. The day list is the `<ol>` — the one
  // in `CardList`, whose contents came back from the API.
  await expect(page.getByRole('dialog')).toBeHidden()

  const listImage = page.locator('ol li img').first()
  await expect(listImage).toBeVisible()
  await expect(page.getByText('EURUSD رنج شده، منتظر شکست')).toBeVisible()

  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5: this spec reads what is inside a card

  // The point of the whole day: it is still there, served off disk.
  const afterReload = page.locator('ol li img').first()
  await expect(afterReload).toBeVisible()
  await expect(afterReload).toHaveAttribute('src', /^\/media\/\d{4}\/\d{2}\//)

  /**
   * And it actually decoded — a broken `<img>` is "visible" too.
   *
   * **Polled, not read once.** `toBeVisible()` above passes as soon as the element has layout, and
   * this image has layout before it has pixels: `width`/`height` and an inline `aspect-ratio` are
   * set from the stored columns precisely so the row does not jump while the bytes arrive (D-050).
   * So "visible" and "decoded" are two different moments, and a single `naturalWidth` read lands
   * between them often enough to fail roughly one run in three.
   *
   * The assertion is unchanged — it is the waiting that was missing. Same family as D-060: an
   * assertion that looked like it was testing the loaded image was testing the reserved box.
   */
  await expect
    .poll(async () => afterReload.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0)
})

test('pasting text into the body still pastes text', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await openADay(page, 'Text paste test')

  await newCardButton(page, 'NOTE').click()

  // A Note labels its body "Note"; an Analysis labels it "Entry". Each kind names its own fields.
  const body = page.getByLabel('Note', { exact: true })
  await body.click()

  // A REAL paste — the OS clipboard and a real Ctrl+V, not a dispatched event.
  //
  // That distinction is the test. A synthetic `ClipboardEvent` is untrusted, so the browser never
  // performs the default insertion and the assertion below would fail whatever the app did. Only
  // a trusted paste can show that the handler declined to interfere with one.
  await page.evaluate(() => navigator.clipboard.writeText('نیویورک بسته شد'))
  await page.keyboard.press('ControlOrMeta+V')

  // The text went in — as plain text, by the #note editor (NOTE-1A) — because the image handler let the event through.
  await expect.poll(() => noteValue(body)).toBe('نیویورک بسته شد')
  await expect(page.locator('form img')).toHaveCount(0)
})

/**
 * **«چسباندن تصویر»** (FIELD-1A item 5, D-577): the clipboard read on a press, for where `Ctrl+V` is not at hand. The
 * first case is the real API — a real PNG written to the browser's clipboard, read back by the button — and the image
 * then takes the picker's own path, so it is saved and served exactly as a pasted one.
 */
test('«Paste image» reads a screenshot off the clipboard into a #note, as a pasted one', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await openADay(page, 'Paste button')

  await newCardButton(page, 'NOTE').click()
  await page.getByLabel('Note', { exact: true }).fill('یک نمودار از کلیپ‌بورد')
  await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([bytes], { type: 'image/png' }) })])
  }, PNG_BASE64)

  await page.locator('[data-paste-image]').click()
  await expect(page.locator('form img')).toHaveCount(1)
  await page.getByRole('button', { name: 'Add Note' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.reload()
  await unfoldAll(page)
  const stored = page.locator('ol li img').first()
  await expect(stored).toHaveAttribute('src', /^\/media\/\d{4}\/\d{2}\//)
  await expect.poll(async () => stored.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
})

test('Ctrl+V into a #note body attaches the screenshot, as it does on an #analysis', async ({ page }) => {
  await openADay(page, 'Paste into note')
  await newCardButton(page, 'NOTE').click()
  // The #note body is the editor since NOTE-1A: the paste lands in it, and the form takes the screenshot, as before.
  await expect(page.locator('[data-note-editor]')).toBeVisible()
  await pasteImage(page, '[data-note-editor]')
  await expect(page.locator('form img')).toHaveCount(1)
})

test('a refused clipboard is said in one line, and nothing is added', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.clipboard, 'read', { configurable: true, value: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) })
  })
  await openADay(page, 'Paste button denied')
  await newCardButton(page, 'NOTE').click()

  await page.locator('[data-paste-image]').click()
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Clipboard access was not given.')
  await expect(page.locator('form img')).toHaveCount(0)
})

/** The phone reaches the journal over plain http, where a browser offers no clipboard read: the picker is the way. */
test('with no clipboard read in this browser, the button is not drawn and the picker stays', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Clipboard.prototype, 'read', { configurable: true, value: undefined })
  })
  await openADay(page, 'Paste button absent')
  await newCardButton(page, 'ANALYSIS').click()

  await expect(page.getByRole('dialog').getByRole('button', { name: 'Add image' })).toBeVisible()
  await expect(page.locator('[data-paste-image]')).toHaveCount(0)
  // «منتظر عکس» reads the clipboard too (SHOT-1 part B, D-1082): not drawn either.
  await expect(page.locator('[data-wait-image]')).toHaveCount(0)
})
