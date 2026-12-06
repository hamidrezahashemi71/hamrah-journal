import { expect, test, type Locator, type Page } from '@playwright/test'

import { accountByApi } from './account-api.ts'
import { blur, dialogClosed, discardPrompt, noteValue, openADay, readScreen, unfoldAll } from './helpers.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **The #note editor, as he uses it** (NOTE-1A, the brief's items 1–3; D-964 … D-967) — the journey against the real
 * server: it autosaves on this browser's interval (set to its 15-s floor here, so the spec waits real seconds, never a
 * faked clock) and writes no history row; closing seals what autosave wrote into ONE row; Ctrl+S saves, stays and writes
 * one more; Esc asks only while words are unwritten; a crash loses nothing the draft kept; headings, a list and RTL and LTR
 * paragraphs reach the read screen; and a note opened and closed untouched sends no write at all and keeps its bytes.
 * Both projects run it, so both page directions.
 *
 * Red-proofs, each against this file alone: `revisionBefore` dropped (the seal's row reads from the last autosave — the
 * history count stays right, so its `from` is asserted); the draft's baseline left at what the note opened with (Esc
 * after an autosave asks — red); the close's seal skipped (the first count red); what a save sent recorded only after its
 * screenshots (`data-integrity-reviewer`'s N1 — the retry answered 409, red).
 */
const row = (page: Page, text: string): Locator => page.locator('ol > li').filter({ hasText: text })
const editor = (page: Page): Locator => page.getByRole('textbox', { name: 'Note', exact: true })
const isWrite = (method: string): boolean => method === 'PUT' || method === 'PATCH' || method === 'POST'
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

/**
 * A note on today's page, open, with the autosave on `autosave` seconds — 15, its floor, unless a test says otherwise.
 * Lightened in FLAKY-5 (D-1063): the account and the card by the API, the interval stored before the page's first
 * script, one load — where it was the accounts screen's form, a post, a stored interval and a reload.
 */
async function aNote(page: Page, name: string, body: string, autosave = '15'): Promise<{ accountId: string; day: string; id: string }> {
  const accountId = await accountByApi(page, name, { risk_pct_max_bp: null, rr_min_hundredths: null })
  const { today } = todayAndYesterday()
  const { id } = await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, occurred_at: `${today}T10:00:00+03:30`, body })
  await page.addInitScript((seconds) => { try { localStorage.setItem('hamrah.noteAutosave', seconds) } catch { /* not this origin's page */ } }, autosave)
  await page.goto(`/#/accounts/${accountId}/${today.slice(0, 7)}?day=${today}`)
  await expect(newCardButton(page, 'PLAN')).toBeEnabled()
  await unfoldAll(page)
  return { accountId, day: today, id }
}

async function stored(page: Page, at: { accountId: string; day: string; id: string }): Promise<{ body: string; body_blocks: unknown }> {
  const read = (await (await page.request.get(`/api/accounts/${at.accountId}/days/${at.day}`)).json()) as { cards: { id: string; body: string; body_blocks: unknown }[] }
  const card = read.cards.find((one) => one.id === at.id)
  if (card === undefined) throw new Error('the note is gone')
  return card
}

async function edits(page: Page, id: string): Promise<{ changes: { field: string; from: unknown; to: unknown }[] }[]> {
  const all = (await (await page.request.get(`/api/cards/${id}/revisions`)).json()) as { seq: number; changes: { field: string; from: unknown; to: unknown }[] }[]
  return all.filter((revision) => revision.seq > 0)
}

const response = (page: Page, id: string, method: string, tail = ''): Promise<unknown> =>
  page.waitForResponse((answer) => answer.request().method() === method && new URL(answer.url()).pathname === `/api/cards/${id}${tail}`, { timeout: 30_000 })

async function openEditor(page: Page, text: string): Promise<void> {
  await row(page, text).getByRole('button', { name: 'Edit' }).click()
  await expect(editor(page)).toBeVisible()
}

/*
 * One journey until FLAKY-5 (D-1063), split at its "and", as FLAKY-3 split its neighbours (D-1010): it ran at 29–30 of
 * its 30 s in a four-shard gate and failed at 30.5 s in another run. The second half starts from the words the first one
 * leaves, so every claim is still asserted — and its rows exactly, never a looser count.
 */
test('autosaves with no history row, and seals once on close', async ({ page }) => {
  const at = await aNote(page, 'Note editor autosave', 'Part 1')
  await openEditor(page, 'Part 1')
  await editor(page).press('Control+End')
  const autosaved = response(page, at.id, 'PUT', '/autosave')
  await page.keyboard.type(' — the range held.')
  await autosaved
  expect((await stored(page, at)).body).toBe('Part 1 — the range held.')
  expect(await edits(page, at.id)).toEqual([])

  // Nothing unwritten: Esc closes at once — and the close seals what autosave wrote, one row from the text before it.
  const sealed = response(page, at.id, 'PATCH')
  await page.keyboard.press('Escape')
  await sealed
  await dialogClosed(page)
  expect((await edits(page, at.id)).map((one) => one.changes)).toEqual([[{ field: 'body', from: 'Part 1', to: 'Part 1 — the range held.' }]])
})

test('saves and stays on Ctrl+S, and Esc asks only while words are unwritten', async ({ page }) => {
  // What the seal above leaves; the autosave at its slowest, so no tick writes the words before the first Esc.
  const at = await aNote(page, 'Note editor save', 'Part 1 — the range held.', '120')
  // Typed and not yet written: Esc asks; a second Esc keeps him writing. Ctrl+S saves, stays open, and is one more row.
  await openEditor(page, 'Part 1 — the range held.')
  await editor(page).press('Control+End')
  await page.keyboard.type(' Then the signal bar.')
  await page.keyboard.press('Escape')
  await expect(discardPrompt(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(discardPrompt(page)).toHaveCount(0)
  const saved = response(page, at.id, 'PATCH')
  await page.keyboard.press('Control+s')
  await saved
  await expect(editor(page)).toBeVisible()
  const theSave = [[{ field: 'body', from: 'Part 1 — the range held.', to: 'Part 1 — the range held. Then the signal bar.' }]]
  expect((await edits(page, at.id)).map((one) => one.changes)).toEqual(theSave)
  // Saved, nothing new: Esc closes with no question and no write.
  await page.keyboard.press('Escape')
  await dialogClosed(page)
  expect((await edits(page, at.id)).map((one) => one.changes)).toEqual(theSave)
  expect((await stored(page, at)).body).toBe('Part 1 — the range held. Then the signal bar.')
})

test('a crash loses nothing the draft kept: reopened, the note comes back as he left it', async ({ page }) => {
  const at = await aNote(page, 'Note editor crash', 'Before the crash')
  await openEditor(page, 'Before the crash')
  await editor(page).press('Control+End')
  await page.keyboard.type(' — and after it')
  // The draft is written as he types (its 0.4-s pause), long before the 15-s autosave; then the page dies.
  await page.waitForTimeout(800)
  await page.reload()
  await unfoldAll(page)
  await openEditor(page, 'Before the crash')
  await expect.poll(() => noteValue(editor(page))).toBe('Before the crash — and after it')
  expect((await stored(page, at)).body).toBe('Before the crash')
})

test('a new note, once its first Ctrl+S made it a card, goes on being drafted — as that card, never the next new note', async ({ page }) => {
  // data-integrity-reviewer's S2 and M2. Autosave at its slowest, so only the draft can bring the last words back.
  await openADay(page, 'Note editor new')
  await page.evaluate(() => { localStorage.setItem('hamrah.noteAutosave', '120') })
  await page.reload()
  await blur(page)
  await page.keyboard.press('5')
  await expect(editor(page)).toBeVisible()
  await page.keyboard.type('First line')
  const created = page.waitForResponse((answer) => answer.request().method() === 'POST' && new URL(answer.url()).pathname === '/api/cards')
  await page.keyboard.press('Control+s')
  await created
  await expect(editor(page)).toBeVisible()
  await page.keyboard.type(' and more')
  await page.waitForTimeout(800)
  await page.reload()
  await unfoldAll(page)
  await openEditor(page, 'First line')
  await expect.poll(() => noteValue(editor(page))).toBe('First line and more')
  await page.keyboard.press('Escape')
  await discardPrompt(page).getByRole('button', { name: 'Close' }).click()
  await dialogClosed(page)
  await blur(page)
  await page.keyboard.press('5')
  await expect.poll(() => noteValue(editor(page))).toBe('')
  await expect(page.getByText(/Restored what you had unsaved/)).toHaveCount(0)
})

test('a heading, a list, and RTL and LTR paragraphs in one note reach the journal and the read screen', async ({ page }) => {
  const at = await aNote(page, 'Note editor shapes', 'Title\none\ntwo\nیادداشت فارسی\nEnglish line')
  await openEditor(page, 'Title')
  const dialog = page.getByRole('dialog')
  const press = async (line: string, button: string): Promise<void> => {
    await editor(page).locator('p').filter({ hasText: line }).click()
    await dialog.getByRole('button', { name: button, exact: true }).click()
  }
  await press('Title', 'Heading')
  await editor(page).locator('p').filter({ hasText: 'one' }).click()
  await page.keyboard.down('Shift')
  await editor(page).locator('p').filter({ hasText: 'two' }).click()
  await page.keyboard.up('Shift')
  await dialog.getByRole('button', { name: 'List', exact: true }).click()
  await press('یادداشت فارسی', 'Right to left')
  await press('English line', 'Left to right')
  const saved = response(page, at.id, 'PATCH')
  await page.keyboard.press('Control+Enter')
  await saved
  await dialogClosed(page)
  expect(await stored(page, at)).toMatchObject({
    body: 'Title\none\ntwo\nیادداشت فارسی\nEnglish line',
    body_blocks: [{ line: 0, block: 'heading' }, { line: 1, block: 'bullet' }, { line: 2, block: 'bullet' }, { line: 3, dir: 'rtl' }, { line: 4, dir: 'ltr' }],
  })

  await row(page, 'Title').locator('time').first().click()
  const page_ = readScreen(page).locator('[data-read-text]')
  await expect(page_.locator('h3')).toHaveText('Title')
  await expect(page_.locator('ul > li')).toHaveText(['one', 'two'])
  await expect(page_.locator('p[dir="rtl"]')).toHaveText('یادداشت فارسی')
  await expect(page_.locator('p[dir="ltr"]')).toHaveText('English line')
})

test('a note opened and closed untouched sends no write, and its stored text stays byte for byte', async ({ page }) => {
  const body = 'بخش ۱ — ساختار  \n\n* سطح PDH را علامت بزن  \n* OR-H at 09:30\n\n'
  const at = await aNote(page, 'Note editor untouched', body)
  const writes: string[] = []
  page.on('request', (request) => { if (isWrite(request.method()) && request.url().includes('/api/cards')) writes.push(`${request.method()} ${request.url()}`) })
  await openEditor(page, 'بخش ۱')
  await expect.poll(() => noteValue(editor(page))).toBe(body)
  await page.keyboard.press('Escape')
  await dialogClosed(page)
  expect(writes).toEqual([])
  expect((await stored(page, at)).body).toBe(body)
})

/*
 * data-integrity-reviewer's re-review, N2 then N1: each write of the editor reads what the last one left. One journey
 * until FLAKY-3 (D-1010), split at its "and": it ran at 25 of its 30 s in a green gate, so a slow machine failed it.
 * The second half starts from the words the first one left, so every assertion stands as it was.
 */
test('a save during an autosave in flight is never refused as changed elsewhere', async ({ page }) => {
  const at = await aNote(page, 'Note editor races', 'Race')
  await openEditor(page, 'Race')
  await editor(page).press('Control+End')
  // The autosave's answer held back two seconds, and Ctrl+S pressed while it is on its way.
  await page.route(`**/api/cards/${at.id}/autosave`, async (route) => {
    await new Promise((settle) => { setTimeout(settle, 2_000) })
    await route.continue()
  })
  const autosaving = page.waitForRequest((request) => request.method() === 'PUT' && new URL(request.url()).pathname === `/api/cards/${at.id}/autosave`, { timeout: 30_000 })
  await page.keyboard.type(' one')
  await autosaving
  await page.keyboard.type(' two')
  const saved = page.waitForResponse((answer) => answer.request().method() === 'PATCH' && new URL(answer.url()).pathname === `/api/cards/${at.id}`, { timeout: 30_000 })
  await page.keyboard.press('Control+s')
  expect((await saved as { status: () => number }).status()).toBe(200)
  await page.unroute(`**/api/cards/${at.id}/autosave`)
})

test('a retry after a screenshot that failed is never refused as changed elsewhere', async ({ page }) => {
  const at = await aNote(page, 'Note editor retries', 'Race one two') // what the save in flight leaves, above
  await openEditor(page, 'Race one two')
  // A screenshot whose upload fails once: the words are saved, the save is pressed again, and it goes through.
  await page.route(`**/api/cards/${at.id}/images`, (route) => route.abort(), { times: 1 })
  await page.locator('[data-note-editor]').evaluate((box, base64) => {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
    const transfer = new DataTransfer()
    transfer.items.add(new File([bytes], 'chart.png', { type: 'image/png' }))
    box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true }))
  }, PNG)
  await expect(page.locator('form img')).toHaveCount(1)
  // Words with it, so the save that loses its screenshot is a save of new text — the case N1 is about.
  await editor(page).press('Control+End')
  await page.keyboard.type(' three')
  const first = page.waitForResponse((answer) => answer.request().method() === 'PATCH' && new URL(answer.url()).pathname === `/api/cards/${at.id}`, { timeout: 30_000 })
  await page.keyboard.press('Control+s')
  expect((await first as { status: () => number }).status()).toBe(200)
  const retry = page.waitForResponse((answer) => answer.request().method() === 'PATCH' && new URL(answer.url()).pathname === `/api/cards/${at.id}`, { timeout: 30_000 })
  await editor(page).press('Control+s')
  expect((await retry as { status: () => number }).status()).toBe(200)
  await expect.poll(async () => ((await (await page.request.get(`/api/accounts/${at.accountId}/days/${at.day}`)).json()) as { images: Record<string, unknown[]> }).images[at.id]?.length ?? 0).toBe(1)
  expect((await stored(page, at)).body).toBe('Race one two three')
})

/**
 * **The text scrolls inside itself** (UX-9 item 3, D-1014): in a window 600 px tall, in the dialog and in full screen, a long
 * note's page scrolls inside itself; the formatting bars, Save, Cancel and × stay on the screen, and the text keeps a room
 * of six lines at least. Geometry is the browser's own — an e2e by rule 13.
 *
 * **But where six lines, the bars and the fields do not fit — the dialog at 600 px — the dialog scrolls**, under a Save row
 * that stays (FORM-FIX-1, his ruling of 2026-11-25: "at least six lines … when the dialog is short, the DIALOG scrolls"; it
 * had shown three lines there and never scrolled).
 * **Since UX-13 item 4 (D-1163) the text is 80 % of the window** (his ruling on item 11: it grows to 80 %, then scrolls), so
 * at 720 px, and in full screen at 600, the dialog scrolls too, under the bars and Save stuck at its foot — until then the
 * claim here was "nothing but the text moves". The page is 80 % of the window, never more.
 * Red-proofs, this file alone: the page's own `overflow-y` taken out (nothing scrolled — red); the fields stacked again
 * (the text's room fell under three lines — red, as at HEAD, where it had none at 600 px and one line at 720).
 */
for (const { full, height } of [
  { full: false, height: 600 },
  { full: false, height: 720 },
  { full: true, height: 600 },
]) {
  test(`a long note scrolls in its text, then the dialog, its bars and Save in reach at ${String(height)} px — ${full ? 'full screen' : 'the dialog'}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height })
    const body = Array.from({ length: 200 }, (_unused, n) => `Line ${String(n + 1)} of a long note.`).join('\n')
    await aNote(page, `Long note ${full ? 'full screen' : 'dialog'} ${String(height)}`, body)
    await openEditor(page, 'Line 1 of a long note.')
    const dialog = page.getByRole('dialog')
    if (full) await dialog.locator('[data-editor-full]').click()

    const parts: [string, Locator][] = [
      ['the paragraph bar', dialog.locator('[data-block-bar]')],
      ['the format bar', dialog.locator('[data-format-bar]')],
      ['Save', dialog.getByRole('button', { name: 'Save changes' })],
      ['Cancel', dialog.getByRole('button', { name: 'Cancel', exact: true })],
      ['×', dialog.locator('[data-dialog-close]')],
    ]
    const onScreen = async (): Promise<void> => {
      for (const [what, part] of parts) {
        const box = await part.boundingBox()
        expect(box, `${what} is drawn`).not.toBeNull()
        if (box === null) continue
        expect(box.y, `${what} starts on the screen`).toBeGreaterThanOrEqual(0)
        expect(box.y + box.height, `${what} ends on the screen`).toBeLessThanOrEqual(height)
      }
    }
    await onScreen()
    const text = dialog.locator('[data-editor-page]')
    const { scroll, client, line } = await text.evaluate((element) => ({
      scroll: element.scrollHeight, client: element.clientHeight, line: element.querySelector('p')?.getBoundingClientRect().height ?? 0,
    }))
    expect(scroll, 'the text is longer than its room, so it scrolls').toBeGreaterThan(client)
    // A room he can write in: six of its own lines at least, whatever the window (FORM-FIX-1; three until then, at 600 px).
    expect(line).toBeGreaterThan(0)
    expect(client, 'the text shows six lines at least').toBeGreaterThanOrEqual(6 * line)
    expect(await text.evaluate((element) => element.getBoundingClientRect().height), 'the page is 80 % of the window, never more').toBeLessThanOrEqual(0.8 * height + 1)
    // Scrolled to its end, the text moved — and the dialog, which cannot hold a page of 80 % and the rest of the form.
    await text.evaluate((element) => { element.scrollTop = element.scrollHeight })
    expect(await text.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
    const moved = await dialog.evaluate((element) => { element.scrollTop = element.scrollHeight; return element.scrollTop })
    expect(moved, 'the dialog scrolls').toBeGreaterThan(0)
    await onScreen()
  })
}