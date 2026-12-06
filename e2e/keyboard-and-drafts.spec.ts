import { expect, test } from '@playwright/test'

import { openWhenFields, pick } from './form-cases.ts'
import { blur, dialogClosed, discardPrompt, noteValue, openADay } from './helpers.ts'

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
    await expect(page.getByRole('button', { name: 'Analysis, shortcut 1' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Note, shortcut 5' })).toBeVisible()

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

    await expect.poll(() => noteValue(body)).toBe('3 معامله امروز')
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

    await expect(page.getByRole('button', { name: 'Analysis, shortcut 1' })).toBeFocused()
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

  /**
   * **A card's text box grows with what he writes, up to 80 % of the window** (UX-13 item 4, D-1163): a #trade's notes, five
   * lines at rest, twelve typed — taller than at rest, every line shown, never past 80 % of the window — and Ctrl+Enter
   * still saves from inside it, every line.
   */
  test('a #trade’s notes grow with twelve lines typed, up to 80 % of the window, and Ctrl+Enter saves them', async ({ page }) => {
    await openADay(page, 'Keyboard notes grow')

    await blur(page)
    await page.keyboard.press('3')
    await expect(page.getByLabel('Volume (lots)')).toBeVisible()

    const notes = page.getByLabel('Notes', { exact: true })
    const height = (): Promise<number> => notes.evaluate((box) => box.getBoundingClientRect().height)
    const rest = await height()
    const lines = Array.from({ length: 12 }, (_unused, n) => `خط ${String(n + 1)} — line ${String(n + 1)} of the trade`)
    await notes.click()
    for (const [index, line] of lines.entries()) {
      if (index > 0) await page.keyboard.press('Enter')
      await page.keyboard.insertText(line)
    }

    expect(await height(), 'taller than at rest').toBeGreaterThan(rest)
    expect(await height(), 'never past 80 % of the window').toBeLessThanOrEqual(0.8 * (page.viewportSize()?.height ?? 0) + 1)
    expect(await notes.evaluate((box) => box.scrollHeight - box.clientHeight), 'every line shown: nothing scrolls inside yet').toBeLessThanOrEqual(0)

    const created = page.waitForRequest((request) => request.method() === 'POST' && new URL(request.url()).pathname === '/api/cards')
    await page.keyboard.press('ControlOrMeta+Enter')
    expect(((await created).postDataJSON() as { body: string }).body, 'Ctrl+Enter saved every line').toBe(lines.join('\n'))
    await dialogClosed(page)
  })

  /**
   * **Ctrl+Enter with the focus outside the form, still in its dialog** (UX-12 item 1, D-1091). A click on the dialog's
   * title leaves the focus on the page's body — the chord on the form never heard it, and the page's own keymap stands
   * aside while a dialog is open, so it did nothing. The window's listener saves it now; a refused save keeps the dialog
   * and what he typed, exactly as a click on Save would.
   */
  test('Ctrl+Enter saves after a click on the dialog’s title, and a refused save stays open', async ({ page }) => {
    await openADay(page, 'Keyboard save outside the form')

    await blur(page)
    await page.keyboard.press('1')
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Entry').fill('Range held above the open')

    // A time that is no time: the chord is refused as the button is, and the dialog keeps his words. At 1280 × 720 an
    // #analysis' day and time are one folded line (D-1172): opened the one way every spec opens it.
    await openWhenFields(page)
    await dialog.getByLabel('Time', { exact: true }).fill('99:99')
    await dialog.getByRole('heading').first().click()
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest('form')))).toBe(false)
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByLabel('Entry')).toHaveValue('Range held above the open')

    await dialog.getByLabel('Time', { exact: true }).fill('10:15')
    await dialog.getByRole('heading').first().click()
    await page.keyboard.press('ControlOrMeta+Enter')
    await dialogClosed(page)
    await expect(page.getByText('Range held above the open')).toBeVisible()
  })

  /**
   * **Two chords during one save write one card** — `data-integrity-reviewer`, 11d second pass, a
   * MODERATE that predates the session. The Save button is disabled while saving, but `requestSubmit()`
   * from the chord ignores that, and a create that has not answered yet leaves nothing to say a card
   * already exists: a second press — or a held key repeating — wrote a second row and uploaded the
   * staged screenshots again. The create is held for a moment here, as pasted screenshots hold it.
   */
  test('a second Ctrl+Enter while the save is in flight writes nothing twice', async ({ page }) => {
    await openADay(page, 'Keyboard double save')

    await blur(page)
    await page.keyboard.press('5')
    const body = page.getByLabel('Note', { exact: true })
    await body.fill('Saved once')

    await page.route('**/api/cards', async (route) => {
      if (route.request().method() === 'POST') await new Promise((resolve) => setTimeout(resolve, 800))
      await route.continue()
    })

    await body.press('ControlOrMeta+Enter')
    await body.press('ControlOrMeta+Enter')
    await dialogClosed(page)
    await page.unroute('**/api/cards')

    // From the server, not the list the dialog refreshed: exactly one card.
    await page.reload()
    await expect(page.locator('ol > li')).toHaveCount(1)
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

    await expect.poll(() => noteValue(page.getByLabel('Note', { exact: true }))).toBe('')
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

  /**
   * **A form with something in it is closed only on purpose** (owner's ruling, 2026-10-18, D-574, replacing D-538). An
   * empty one still closes on Esc (the tests above); once he has typed, Esc and × ask «Unsaved changes — close?» —
   * a second Esc is «Keep editing», because a reflexive pair of presses must lose nothing — and a click beside the
   * form never closes it, typed in or not. «Close» on the question, like Cancel, closes it and keeps the draft.
   */
  test('Esc and × ask once he has typed, a click beside it does nothing, and closing keeps the draft', async ({ page }) => {
    await openADay(page, 'Dismiss on purpose')
    const form = page.getByRole('dialog')
    const note = page.getByLabel('Note', { exact: true })

    await blur(page)
    await page.keyboard.press('5')
    // Nothing typed yet: a click beside it is still not a way out.
    await page.mouse.click(5, 5)
    await expect(form).toBeVisible()

    await note.fill('بازار رنج است')
    await page.mouse.click(5, 5)
    await expect(discardPrompt(page)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(discardPrompt(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(discardPrompt(page)).toHaveCount(0)
    await expect(form).toBeVisible()
    await expect.poll(() => noteValue(note)).toBe('بازار رنج است')

    // × asks the same question; «Close» closes, and what he typed is still his draft — at once, with no wait for the
    // draft's debounce: the form writes it as it goes.
    await note.fill('بازار رنج است، بستم')
    await form.locator('[data-dialog-close]').click()
    await discardPrompt(page).getByRole('button', { name: 'Close' }).click()
    await dialogClosed(page)
    await blur(page)
    await page.keyboard.press('5')
    await expect.poll(() => noteValue(note)).toBe('بازار رنج است، بستم')

    // Emptied again, it is an empty form again — and Esc is the cancel it always was.
    await note.fill('')
    await page.keyboard.press('Escape')
    await dialogClosed(page)

    await blur(page)
    await page.keyboard.press('5')
    await note.fill('بازار رنج است')
    await page.waitForTimeout(700)
    await form.getByRole('button', { name: 'Cancel' }).click()
    await dialogClosed(page)
    await expect(page.locator('ol > li')).toHaveCount(0)

    // A minute later on the page's clock, as on 2026-10-31 at 12:56 → 12:57: the draft comes back with the time it was
    // written at, which was the clock's and never his — it must not make an emptied form ask (UX-7 item 10, D-848).
    await page.clock.setFixedTime(new Date(Date.now() + 61_000))
    await blur(page)
    await page.keyboard.press('5')
    await expect.poll(() => noteValue(note)).toBe('بازار رنج است')
    await expect(page.getByText(/Restored what you had unsaved/)).toBeVisible()

    // UX-7 item 10 (D-848): judged at the press, never one step behind — the edit and the Esc in one task, with no
    // frame between them for an effect to run in (the RTL flake of 2026-10-31 at the `fill('')` above, made certain).
    // Since NOTE-1A the #note body is the editor, a contenteditable: the page's text changed and Esc pressed in one task,
    // before ProseMirror's observer has read the change — the dialog must still judge the text as the page holds it (D-967).
    const editThenEsc = (text: string) => note.evaluate((box, value) => {
      const paragraph = box.firstElementChild ?? box
      paragraph.textContent = value
      box.dispatchEvent(new Event('input', { bubbles: true }))
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    }, text)
    // Emptied in the same task as Esc: an empty form again, so it closes and asks nothing.
    await editThenEsc('')
    await dialogClosed(page)
    await expect(discardPrompt(page)).toHaveCount(0)
    // Typed in the same task as Esc: it asks.
    await blur(page)
    await page.keyboard.press('5')
    await expect.poll(() => noteValue(note)).toBe('')
    await editThenEsc('بازار رنج است')
    await expect(discardPrompt(page)).toBeVisible()
    await discardPrompt(page).getByRole('button', { name: 'Close' }).click()
    await dialogClosed(page)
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

    await expect.poll(() => noteValue(page.getByLabel('Note', { exact: true }))).toBe('')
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

/**
 * **The caret stays where he types** (UX-12 item 2, his note #N-86QQX item 2; D-1092; DS §9 P7). With entry set and the
 * target following 1R, each key typed into the stop is followed by the journal writing the target — and that write used
 * to rewrite the stop he was typing in to the symbol's decimals: `3611` became `3611.00` with the caret thrown to the
 * end, and `3611.3` became `3611.30`. `texts.test.ts` holds the arithmetic of every key; this holds the caret, which only
 * a browser has.
 */
test('a stop typed key by key with the 1R target following keeps every key and the caret where it was', async ({ page }) => {
  await openADay(page, 'Caret in the stop')
  await blur(page)
  await page.keyboard.press('2')
  const dialog = page.getByRole('dialog')
  await pick(page, 'Symbol', 'XAUUSD')
  await pick(page, 'Direction', 'SHORT')
  await dialog.getByLabel('Entry', { exact: true }).fill('3600.00')
  const stop = dialog.getByLabel('Stop', { exact: true })
  const target = dialog.getByLabel('Target', { exact: true })
  const caret = (): Promise<number | null> => stop.evaluate((box) => (box as HTMLInputElement).selectionStart)

  await stop.click()
  let typed = ''
  for (const key of '3611.63') {
    typed += key
    await page.keyboard.type(key)
    await expect(stop).toHaveValue(typed)
    expect(await caret(), `the caret after «${typed}»`).toBe(typed.length)
  }
  await expect(target).toHaveValue('3588.37')

  // A digit edited in the middle: the caret after «3611.6», Backspace, then «5».
  await stop.evaluate((box) => { (box as HTMLInputElement).setSelectionRange(6, 6) })
  await page.keyboard.press('Backspace')
  await expect(stop).toHaveValue('3611.3')
  expect(await caret()).toBe(5)
  await page.keyboard.type('5')
  await expect(stop).toHaveValue('3611.53')
  expect(await caret()).toBe(6)
  await expect(target).toHaveValue('3588.47')
})
