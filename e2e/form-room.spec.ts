import { expect, test, type Locator, type Page } from '@playwright/test'

import { accountByApi } from './account-api.ts'
import { dialogClosed, openADay, PNG_BASE64, unfoldAll } from './helpers.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'
import { kindRow, newCardButton } from './kind-row.ts'

/**
 * **A card's form keeps room for his words, however many pictures it holds** (FORM-FIX-1, the owner's defect of 2026-11-25
 * 15:12). With seven pictures the #note's dialog gave every part its height but the text: the text's box went to nothing,
 * and the formatting bars — its neighbours in the same box — were drawn over «نویسنده», «روز» and «زمان وقوع» under them.
 *
 * Geometry is the browser's own, so an e2e by rule 13. What is held, at his window (800 × 860), at the phone's width, and
 * at a wide one (the dialog is 48rem tall at most, so a large window collapsed as his did):
 *
 * - the text shows six lines of the form's type at least, whatever else the form holds;
 * - no part of the form is drawn over another, and nothing runs past the dialog sideways;
 * - Save and Cancel are on the screen at the top of the form and at its end — the dialog is what scrolls;
 * - the pictures are one row of thumbnails, scrolled sideways, every one of them reachable.
 *
 * Both projects run it, so both page directions. The #note is the one kind whose text fills its dialog; every other kind's
 * form is as tall as its parts and its dialog has always scrolled (measured 2026-12-01 with seven pictures, at the same
 * three sizes: no part over another, the text's five rows whole).
 *
 * Red-proofs, this file alone, each red: the page's floor taken out, or five lines; the dialog's body capped at the dialog (the
 * form cut under its content, at 390); the room's row at nothing (the bars over the fields, at 390); the strip wrapping, not
 * scrolling, or its thumbnails at their own height; the action row `static` (Save under the window's foot); the dialog
 * `overflow: hidden` (the wheel moves nothing).
 *
 * **Since UX-13 item 4 (D-1163) the text grows to 80 % of the window**, so at the form's top a long note runs past the window
 * and the bars are stuck at the dialog's foot over its last lines, by design; that one pair is let through there — at the
 * form's end the check is whole. The growth itself is the last test here.
 *
 * **Since UX-13 item 11-1 (D-1172) a small window — under 900 px wide or 800 px high — makes the text the main box**: his
 * window and the phone width above are small, so they hold all of this with the day and time folded to one line and the
 * pictures 64 px high; the small window's own order is the test after the sizes.
 */
const SIZES = [
  { name: 'his window', width: 800, height: 860 },
  { name: 'the phone width', width: 390, height: 844 },
  { name: 'a wide window', width: 1440, height: 900 },
] as const

/** Seven pictures as he pastes them: charts wider than tall, and a phone's. The row records the size the form reserves. */
const PICTURES = [[1280, 720], [400, 860], [693, 502], [1280, 720], [400, 860], [1366, 768], [400, 860]] as const

const FLOOR_LINES = 6

async function aNoteWithPictures(page: Page, name: string, body: string): Promise<{ accountId: string; day: string; id: string }> {
  const accountId = await accountByApi(page, name, { risk_pct_max_bp: null, rr_min_hundredths: null })
  const { today } = todayAndYesterday()
  const { id } = await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, occurred_at: `${today}T10:00:00+03:30`, body })
  for (const [index, [width, height]] of PICTURES.entries()) {
    const response = await page.request.post(`/api/cards/${id}/images`, {
      multipart: {
        file: { name: `shot-${String(index + 1)}.png`, mimeType: 'image/png', buffer: Buffer.from(PNG_BASE64, 'base64') },
        width: String(width), height: String(height),
      },
    })
    expect(response.status(), 'the picture was stored').toBe(201)
  }
  await page.goto(`/#/accounts/${accountId}/${today.slice(0, 7)}?day=${today}`)
  await expect(newCardButton(page, 'PLAN')).toBeEnabled()
  await unfoldAll(page)
  await kindRow(page, 'NOTE').getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(page.locator('dialog form img')).toHaveCount(PICTURES.length)
  return { accountId, day: today, id }
}

interface Part { readonly what: string; readonly top: number; readonly bottom: number; readonly left: number; readonly right: number }

/**
 * Every part of the form as it is drawn: its own children, and — for the editor's room — the page and the bars inside it.
 * The action row is measured apart: it is stuck to the dialog's foot, so what scrolls passes under it by design.
 */
const partsOf = (dialog: Locator): Promise<Part[]> => dialog.locator('form').evaluate((form) => {
  const parts: Element[] = []
  for (const child of form.children) {
    if (child.matches('[data-action-row]')) continue
    if (child.matches('[data-editor-room]')) parts.push(...child.querySelectorAll('[data-editor-page], [data-block-bar], [data-format-bar], [data-autosave-status]'))
    else parts.push(child)
  }
  return parts.map((part) => {
    const { top, bottom, left, right } = part.getBoundingClientRect()
    const name = [...part.attributes].find((one) => one.name.startsWith('data-'))
    return { what: name === undefined ? part.className : `${name.name}=${name.value}`, top, bottom, left, right }
  })
})

function overlapsOf(parts: readonly Part[]): string[] {
  const found: string[] = []
  for (const [index, one] of parts.entries()) {
    for (const other of parts.slice(index + 1)) {
      const down = Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top)
      const across = Math.min(one.right, other.right) - Math.max(one.left, other.left)
      if (down > 1 && across > 1) found.push(`${one.what} over ${other.what} by ${down.toFixed(0)} px`)
    }
  }
  return found
}

/** Save and Cancel, wholly on the screen — with the dialog at its top, and scrolled to its end. */
async function saveRowInView(page: Page, dialog: Locator, height: number): Promise<void> {
  for (const where of ['top', 'end'] as const) {
    await dialog.evaluate((element, place) => { element.scrollTop = place === 'top' ? 0 : element.scrollHeight }, where)
    for (const name of ['Save changes', 'Cancel']) {
      const box = await page.getByRole('dialog').getByRole('button', { name, exact: true }).boundingBox()
      expect(box, `${name} is drawn`).not.toBeNull()
      expect(box?.y ?? -1, `${name} starts on the screen, at the form's ${where}`).toBeGreaterThanOrEqual(0)
      expect((box?.y ?? 0) + (box?.height ?? 0), `${name} ends on the screen, at the form's ${where}`).toBeLessThanOrEqual(height)
    }
  }
}

for (const size of SIZES) {
  test(`a #note with seven pictures keeps six lines of text, and no part over another — ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await aNoteWithPictures(page, `Form room ${size.name}`, Array.from({ length: 60 }, (_unused, n) => `Line ${String(n + 1)} of a note.`).join('\n'))
    const dialog = page.getByRole('dialog')

    const room = await dialog.locator('[data-editor-page]').evaluate((text) => {
      const surface = text.querySelector('[data-note-editor]')
      const style = surface === null ? null : getComputedStyle(surface)
      return {
        text: text.clientHeight, scrolls: text.scrollHeight > text.clientHeight,
        line: Number.parseFloat(style?.lineHeight ?? '0'),
        frame: Number.parseFloat(style?.paddingBlockStart ?? '0') + Number.parseFloat(style?.paddingBlockEnd ?? '0')
          + Number.parseFloat(style?.borderBlockStartWidth ?? '0') + Number.parseFloat(style?.borderBlockEndWidth ?? '0'),
      }
    })
    expect(room.line, 'the form’s line').toBeGreaterThan(0)
    expect(room.text - room.frame, 'the text shows six lines at least').toBeGreaterThanOrEqual(FLOOR_LINES * room.line - 1)
    expect(room.scrolls, 'the long note scrolls inside its own room').toBe(true)

    // At the form's top the page runs past the window (80 % of it since D-1163), and the bars under it are stuck at the
    // dialog's foot over its last lines — by design, as Save is over what scrolls. Every other pair holds here, and at the
    // form's end (below) every pair does.
    const stuck = /^data-editor-page=.* over data-(block-bar|format-bar|autosave-status)=/
    expect(overlapsOf(await partsOf(dialog)).filter((one) => !stuck.test(one)), 'no part of the form over another').toEqual([])
    expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth), 'nothing runs past the dialog sideways').toBeLessThanOrEqual(0)
    // The cause itself: the form is as tall as its parts — none runs past its own box, which is what drew the bars over the fields.
    const end = await dialog.locator('form').evaluate((form) => form.getBoundingClientRect().bottom)
    expect((await partsOf(dialog)).filter((part) => part.bottom > end + 1).map((part) => part.what), 'the form is not cut under its content').toEqual([])

    // One row of thumbnails, scrolled sideways: the pictures are what yields, never the text.
    const shots = await dialog.locator('form li[data-key]').evaluateAll((items) => items.map((item) => {
      const { top, height } = item.getBoundingClientRect()
      return { top: Math.round(top), height }
    }))
    expect(shots).toHaveLength(PICTURES.length)
    expect(new Set(shots.map((shot) => shot.top)).size, 'one row').toBe(1)
    expect(Math.max(...shots.map((shot) => shot.height)), 'a thumbnail, not a picture').toBeLessThanOrEqual(80)

    // His wheel, not a script's scroll: what the window cannot hold is reached — over the title, so it is the dialog that moves.
    const past = await dialog.evaluate((element) => element.scrollHeight - element.clientHeight)
    if (size.name === 'the phone width') expect(past, 'the phone width cannot hold it all').toBeGreaterThan(0)
    await dialog.getByRole('heading', { level: 2 }).hover()
    await page.mouse.wheel(0, past + 100)
    await expect.poll(() => dialog.evaluate((element) => element.scrollTop)).toBeGreaterThanOrEqual(past - 1)

    await saveRowInView(page, dialog, size.height)
    expect(overlapsOf(await partsOf(dialog)), 'nor at the form’s end').toEqual([])

    // Every picture can be reached: the last one's controls come into view when the keyboard arrives at them.
    const last = dialog.getByRole('button', { name: 'Remove screenshot 7 of 7' })
    await last.focus()
    const inStrip = await last.evaluate((button) => {
      const strip = button.closest('ul')?.getBoundingClientRect()
      const { left, right } = button.getBoundingClientRect()
      return strip !== undefined && left >= strip.left - 1 && right <= strip.right + 1
    })
    expect(inStrip, 'the last picture’s controls are inside the strip’s own view').toBe(true)
  })
}

/**
 * **In a small window a #note's text is the main box** (UX-13 item 11-1, his Q2 = B; D-1172). A #note with seven pictures,
 * opened on one line: its day and time are ONE line carrying what it folds (Day, «Happened on» — it has an instant — and Time),
 * its author and reminder share a row where the window has two columns, its pictures are one row 64 px high — and the text
 * takes the rest: 40 % of the window at least, at rest. Nothing is drawn over anything, folded or open; the press opens the
 * boxes in place with Day's focus, and a form opened again is folded again.
 */
const SMALL = [
  { name: 'his window', width: 800, height: 860, columns: 2 },
  { name: 'a phone', width: 390, height: 800, columns: 1 },
] as const

for (const size of SMALL) {
  test(`in a small window a #note's text is the main box, its day and time one line — ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await aNoteWithPictures(page, `Form small ${size.name}`, 'Line 1 of a note.')
    const dialog = page.getByRole('dialog')
    const folded = dialog.locator('[data-when-folded]')

    await expect(folded.locator('dt'), 'the line carries what it folds').toHaveText(['Day', 'Happened on', 'Time'])
    await expect(folded.locator('dd').last()).toHaveText('10:00')
    await expect(dialog.getByLabel('Time', { exact: true }), 'no box behind the line').toHaveCount(0)

    const text = await dialog.locator('[data-editor-page]').evaluate((element) => element.getBoundingClientRect().height)
    expect(text, 'the text is 40 % of the window at least, at rest').toBeGreaterThanOrEqual(0.4 * size.height)
    const thumbnails = await dialog.locator('form li[data-key] img').evaluateAll((images) => images.map((image) => image.getBoundingClientRect().height))
    expect(thumbnails, 'every picture, 64 px high').toEqual(PICTURES.map(() => 64))
    const rows = await dialog.locator('form').evaluate((form) => ['[data-form-part="author"]', '[data-reminder-fields]'].map((part) => Math.round(form.querySelector(part)?.getBoundingClientRect().top ?? -1)))
    expect(new Set(rows).size, size.columns === 2 ? 'the author and the reminder share a row' : 'one column: one under the other').toBe(size.columns === 2 ? 1 : 2)
    expect(overlapsOf(await partsOf(dialog)), 'no part over another, folded').toEqual([])

    await folded.getByRole('button', { name: 'Change the day and time', exact: true }).click()
    await expect(dialog.getByLabel('Day', { exact: true }), 'the boxes open in place, Day first').toBeFocused()
    await expect(dialog.getByLabel('Time', { exact: true })).toHaveValue('10:00')
    await expect(folded).toHaveCount(0)
    expect(overlapsOf(await partsOf(dialog)), 'nor open').toEqual([])

    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    await dialogClosed(page)
    await kindRow(page, 'NOTE').getByRole('button', { name: 'Edit', exact: true }).click()
    await expect(page.getByRole('dialog').locator('[data-when-folded]'), 'opened again, folded again').toBeVisible()
  })
}

/**
 * **In a small window an #analysis' text opens at half the window, and grows to 80 %** (UX-13 item 11-1, his Q2 = B; D-1173 —
 * its own commit, scope-warden's cut 6). At 1280 × 720, where every e2e runs, a new #analysis' text box rests at half the
 * window's height, and forty lines grow it to 80 % of the window — no further. A large window is not small: there it rests
 * at its five lines, as every other kind's text does.
 */
const ANALYSIS = [
  { name: '1280 × 720, small', width: 1280, height: 720, small: true },
  { name: '1440 × 900, large', width: 1440, height: 900, small: false },
] as const

for (const size of ANALYSIS) {
  test(`an #analysis' text at rest, and grown — ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await openADay(page, `Form analysis ${size.name}`)
    await newCardButton(page, 'ANALYSIS').click()
    const box = page.getByRole('dialog').getByLabel('Entry', { exact: true })
    const height = (): Promise<number> => box.evaluate((element) => element.getBoundingClientRect().height)
    const rest = await height()
    if (!size.small) {
      expect(rest, 'a large window: its five lines, under half the window').toBeLessThan(0.5 * size.height)
      return
    }
    expect(rest, 'half the window at rest').toBeGreaterThanOrEqual(0.5 * size.height - 1)
    await box.fill(Array.from({ length: 40 }, (_unused, n) => `Line ${String(n + 1)} of a reading.`).join('\n'))
    const grown = await height()
    expect(grown, 'it grew from there').toBeGreaterThan(rest)
    expect(grown, 'to 80 % of the window').toBeGreaterThanOrEqual(0.8 * size.height - 1)
    expect(grown, 'and no further').toBeLessThanOrEqual(0.8 * size.height + 1)
  })
}

/**
 * **His text grows to 80 % of the window as he writes, then scrolls inside** (UX-13 item 4, D-1163; the owner's ruling on
 * item 11). A #note with seven pictures, opened on one line: forty more typed, and the page has grown from its rest height
 * to 80 % of the window — no further — and scrolls inside past it; the bars under it and Save are on the screen, and the
 * line he is typing is above the bars, never under them; Ctrl+Enter saves every line. In the dialog at 1280 × 720 (the size
 * every e2e runs at), and in the dialog and «تمام‌صفحه» at his 1918 × 1089.
 */
const GROWS = [
  { name: 'the dialog at 1280 × 720', width: 1280, height: 720, full: false },
  // The dialog rests at 48rem here, under the page's 80 %: it grows with the text up to the window less its margin.
  { name: 'the dialog at 1918 × 1089', width: 1918, height: 1089, full: false },
  { name: 'full screen at 1918 × 1089', width: 1918, height: 1089, full: true },
] as const

for (const size of GROWS) {
  test(`a #note's text grows to 80 % of the window as he types, then scrolls, the bars and Save in view — ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    const at = await aNoteWithPictures(page, `Form grows ${size.name}`, 'Line 1 of a note.')
    const dialog = page.getByRole('dialog')
    if (size.full) {
      // The full screen is another dialog: its editor is mounted anew and takes the focus, its caret at the start — wait for it.
      await dialog.locator('[data-editor-full]').click()
      await expect(dialog.locator('[data-editor-full]')).toHaveAttribute('aria-pressed', 'true')
    }
    await expect(page.locator('[data-note-editor]')).toBeFocused()
    const text = dialog.locator('[data-editor-page]')
    const rest = await text.evaluate((element) => element.getBoundingClientRect().height)

    // Every key through ProseMirror's own keymap: End and Ctrl+End are the browser's, and ProseMirror reads the caret they
    // move a moment later — an Enter at once after them split the line at its start (probed: the page's caret at 17,
    // ProseMirror's at 0). Ctrl+A is ProseMirror's, and the first line is typed over it.
    await page.keyboard.press('Control+a')
    const lines = Array.from({ length: 41 }, (_unused, n) => `Line ${String(n + 1)} of a note.`)
    for (const [index, line] of lines.entries()) {
      if (index > 0) await page.keyboard.press('Enter')
      await page.keyboard.insertText(line)
    }

    const grown = await text.evaluate((element) => ({ height: element.getBoundingClientRect().height, scrolls: element.scrollHeight > element.clientHeight }))
    expect(grown.height, 'the page grew from its rest height').toBeGreaterThan(rest)
    expect(grown.height, 'to 80 % of the window').toBeGreaterThanOrEqual(0.8 * size.height - 1)
    expect(grown.height, 'and no further').toBeLessThanOrEqual(0.8 * size.height + 1)
    expect(grown.scrolls, 'past it, the page scrolls inside').toBe(true)
    // The dialog grew with it, to its ceiling — the window less its margin — never staying at its rest height under a taller page.
    const box = await dialog.evaluate((element) => ({ height: element.getBoundingClientRect().height, ceiling: Number.parseFloat(getComputedStyle(element).maxHeight) }))
    expect(box.height, 'the dialog grew to the window less its margin').toBeGreaterThanOrEqual(box.ceiling - 1)

    const inView = async (where: string): Promise<void> => {
      for (const [what, part] of [
        ['the paragraph bar', dialog.locator('[data-block-bar]')],
        ['the format bar', dialog.locator('[data-format-bar]')],
        ['Save', dialog.getByRole('button', { name: 'Save changes', exact: true })],
        ['Cancel', dialog.getByRole('button', { name: 'Cancel', exact: true })],
      ] as const) {
        const box = await part.boundingBox()
        expect(box, `${what} is drawn`).not.toBeNull()
        expect(box?.y ?? -1, `${what} starts on the screen, ${where}`).toBeGreaterThanOrEqual(0)
        expect((box?.y ?? 0) + (box?.height ?? 0), `${what} ends on the screen, ${where}`).toBeLessThanOrEqual(size.height)
      }
    }
    await inView('as he types')
    // The line he is typing — the last — is in view above the bars' own box, never under it.
    const typing = await page.locator('[data-note-editor] > p').last().evaluate((line) => {
      const foot = document.querySelector('[data-block-bar]')?.parentElement?.getBoundingClientRect()
      return { bottom: line.getBoundingClientRect().bottom, top: line.getBoundingClientRect().top, foot: foot?.top ?? -1 }
    })
    expect(typing.top, 'the line he is typing is on the screen').toBeGreaterThanOrEqual(0)
    expect(typing.bottom, 'the line he is typing ends above the bars').toBeLessThanOrEqual(typing.foot + 1)
    // And at the form's top, the dialog scrolled back to it: the page runs past the window, and the bars are stuck at the
    // dialog's foot over its last lines — still on the screen.
    await dialog.evaluate((element) => { element.scrollTop = 0 })
    await inView('at the form’s top')

    await page.keyboard.press('Control+Enter')
    await dialogClosed(page)
    const read = (await (await page.request.get(`/api/accounts/${at.accountId}/days/${at.day}`)).json()) as { cards: { id: string; body: string }[] }
    expect(read.cards.find((card) => card.id === at.id)?.body, 'Ctrl+Enter saved every line').toBe(lines.join('\n'))
  })
}
