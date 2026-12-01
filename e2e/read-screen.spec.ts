import { expect, test, type Locator, type Page } from '@playwright/test'

import { dialogClosed, openADay, readScreen, unfoldAll } from './helpers.ts'
import { accountOnPage, postCard, todayAndYesterday } from './journal-api.ts'
import { pngOf } from './png.ts'

/**
 * **The read screen** (READ-1, owner's rulings of 2026-11-02): a click on a card's surface opens it to READ, full-screen;
 * ←/→ walk the day in the feed's own order — a card, then the cards drawn under it, each on its own screen and never
 * inline, the meta line saying how many (ruling (c)); Esc gives the page back where it was; a mark set with the bar on
 * selected words is stored, and the feed shows it (ruling (a)). Both projects run it, so both directions: on a
 * right-to-left page the next card is ←.
 *
 * Its pictures, in their three sizes (UX-12 item 4, D-1112; the owner's ruling of 2026-11-23 14:34): at their own pixels and
 * never wider than the text, a press smaller and a second back, the corner's icon the full view — whose ←/→ walk this
 * card's pictures and never the day. Red-proofs: the column 80rem again; the small size not applied; the arrows not stopped
 * in the full view (the read card changes).
 *
 * Red-proofs, each against this file alone: the walk read flat in the day's order (the walk case red); the restore
 * scrolling to the top instead (the scroll case red); the mark kept on screen and never saved (the mark case red).
 */
const row = (page: Page, text: string): Locator => page.locator('ol > li').filter({ hasText: text })
const readText = (page: Page): Locator => readScreen(page).locator('[data-read-text]')

async function nextKeys(page: Page): Promise<{ next: string; previous: string }> {
  const rtl = (await page.evaluate(() => document.documentElement.dir)) === 'rtl'
  return rtl ? { next: 'ArrowLeft', previous: 'ArrowRight' } : { next: 'ArrowRight', previous: 'ArrowLeft' }
}

async function notes(page: Page, name: string, bodies: readonly (readonly [string, string])[]): Promise<{ accountId: string; ids: string[] }> {
  await openADay(page, name)
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const ids: string[] = []
  for (const [time, body] of bodies) {
    ids.push((await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, occurred_at: `${today}T${time}:00+03:30`, body })).id)
  }
  return { accountId, ids }
}

async function attach(page: Page, childId: string, parentId: string): Promise<void> {
  const response = await page.request.put(`/api/cards/${childId}/attachment`, { data: { parent_id: parentId } })
  expect(response.status(), await response.text()).toBe(200)
}

test('a click on a card reads it; ←/→ walk the day, the cards drawn under one right after it, each on its own screen', async ({ page }) => {
  const { ids } = await notes(page, 'Read walk', [['09:00', 'Asia range.'], ['09:30', 'London open.'], ['10:00', 'Swept the high.'], ['10:30', 'Took the retest.'], ['11:00', 'Done for the day.']])
  const [asia, , swept, retest] = ids
  await attach(page, swept ?? '', asia ?? '')
  await attach(page, retest ?? '', asia ?? '')
  await page.reload()
  await unfoldAll(page)
  const { next, previous } = await nextKeys(page)

  await row(page, 'Asia range.').locator('time').first().click()
  await expect(readText(page)).toHaveText('Asia range.')
  // Its children are not drawn inline: the meta line counts them.
  await expect(readScreen(page).locator('[data-read-attached]')).toHaveText('2 attached cards')
  await expect(readScreen(page).getByText('Swept the high.')).toHaveCount(0)

  const walked: (string | null)[] = []
  for (let step = 0; step < 5; step += 1) {
    await page.keyboard.press(next)
    walked.push(await readText(page).textContent())
  }
  // The children right after their parent, then the day goes on — and nowhere past its end.
  expect(walked).toEqual(['Swept the high.', 'Took the retest.', 'London open.', 'Done for the day.', 'Done for the day.'])
  await page.keyboard.press(previous)
  await expect(readText(page)).toHaveText('London open.')
})

test('Esc gives the page back where it was — from a click, and from «Read» in the «…» menu, back to that menu', async ({ page }) => {
  // A day taller than the window, so "where it was" is a place.
  const filler = 'A line he wrote.\nAnother line.\nA third.\nAnd a fourth.'
  await notes(page, 'Read scroll', Array.from({ length: 14 }, (_, at) => [`${String(9 + Math.floor(at / 2)).padStart(2, '0')}:${at % 2 === 0 ? '00' : '30'}`, `Note ${String(at + 1)}.\n${filler}`] as const))
  await page.reload()
  await unfoldAll(page)
  const target = row(page, 'Note 9.')
  await target.evaluate((li) => { li.scrollIntoView({ block: 'center' }) })
  const where = async () => page.evaluate(() => ({
    scrollY: Math.round(window.scrollY),
    top: Math.round(document.querySelector('ol > li:nth-child(9)')?.getBoundingClientRect().top ?? Number.NaN),
  }))
  const before = await where()
  expect(before.scrollY, 'the page really scrolled').toBeGreaterThan(0)

  await target.locator('time').first().click()
  await expect(readText(page)).toHaveText(/^Note 9\./)
  await page.keyboard.press((await nextKeys(page)).next)
  await expect(readText(page)).toHaveText(/^Note 10\./)
  await page.keyboard.press('Escape')
  await dialogClosed(page)
  await expect.poll(where).toEqual(before)

  // The keyboard's way in, and back out to the «…» it came from.
  await target.locator('[data-card-chip]').hover()
  await target.locator('[data-card-menu]').click()
  await page.locator('[data-card-read]').click()
  await expect(readText(page)).toHaveText(/^Note 9\./)
  await page.keyboard.press('Escape')
  await dialogClosed(page)
  await expect.poll(where).toEqual(before)
  await expect(target.locator('[data-card-menu]')).toBeFocused()
})

/** Pictures of exactly these widths on a card, in this order. */
async function attachPictures(page: Page, cardId: string, sizes: readonly (readonly [number, number])[]): Promise<void> {
  for (const [width, height] of sizes) {
    const response = await page.request.post(`/api/cards/${cardId}/images`, {
      multipart: { file: { name: `${String(width)}.png`, mimeType: 'image/png', buffer: pngOf(width, height) }, width: String(width), height: String(height) },
    })
    expect(response.status(), await response.text()).toBe(201)
  }
}

test('a picture at its own size, smaller on a press and back; its icon fills the page, where ←/→ walk the card’s pictures', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { ids } = await notes(page, 'Read pictures', [['09:00', 'Two captures.'], ['10:00', 'The next card.']])
  await attachPictures(page, ids[0] ?? '', [[693, 502], [1280, 720], [400, 700]])
  await page.reload()
  await unfoldAll(page)
  const { next, previous } = await nextKeys(page)

  await row(page, 'Two captures.').locator('time').first().click()
  const shot = (at: number): Locator => readScreen(page).locator(`[data-read-shot="${String(at)}"]`)
  const width = async (at: number): Promise<number> => Math.round((await shot(at).locator('img').boundingBox())?.width ?? -1)
  // A capture at its own pixels; a chart no wider than the text (48rem, its border in it); a phone's picture as it is.
  await expect.poll(() => width(0)).toBe(693)
  await expect.poll(() => width(1)).toBe(768 - 2)
  await expect.poll(() => width(2)).toBeLessThanOrEqual(400)
  expect((await shot(1).boundingBox())?.width ?? 0).toBeLessThanOrEqual((await readText(page).boundingBox())?.width ?? 0)

  // Smaller still, and back — and the phone's picture has no smaller size, so no press of it.
  const press = (at: number): Locator => shot(at).locator('button').first()
  await expect(press(0)).toHaveAccessibleName('Image 1 · Smaller')
  await press(0).click()
  await expect.poll(() => width(0)).toBe(540)
  await expect(press(0)).toHaveAccessibleName('Image 1 · Normal size')
  await press(0).click()
  await expect.poll(() => width(0)).toBe(693)
  await expect(press(2)).toHaveAccessibleName('Image 3')
  await expect(press(2)).toHaveAttribute('aria-disabled', 'true')

  // Its number and its icon are on the picture's own corners, whichever way the page runs.
  const corners = await shot(0).evaluate((item) => {
    const box = item.getBoundingClientRect()
    const left = (selector: string): number => (item.querySelector(selector)?.getBoundingClientRect().left ?? Number.NaN) - box.left
    return { number: left('[data-shot-number]'), icon: left('[data-read-full]'), middle: box.width / 2 }
  })
  const rtl = next === 'ArrowLeft'
  expect(corners.number < corners.middle).toBe(!rtl)
  expect(corners.icon < corners.middle).toBe(rtl)

  // The full view, inside the same dialog: the arrows are the pictures', stop at both ends, and the card stays.
  const full = readScreen(page).locator('[data-read-frame] img')
  await shot(0).locator('[data-read-full]').click()
  await expect(full).toHaveAttribute('alt', 'Image 1')
  await page.keyboard.press(previous)
  await expect(full).toHaveAttribute('alt', 'Image 1')
  await page.keyboard.press(next)
  await expect(full).toHaveAttribute('alt', 'Image 2')
  await page.keyboard.press(next)
  await page.keyboard.press(next)
  await expect(full).toHaveAttribute('alt', 'Image 3')
  await page.keyboard.press('Escape')
  await expect(full).toHaveCount(0)
  await expect(readText(page), 'the arrows walked no day').toHaveText('Two captures.')
  await expect(shot(0).locator('[data-read-full]'), 'back on the icon it came from').toBeFocused()

  // On the page itself the arrows are the day's again.
  await page.keyboard.press(next)
  await expect(readText(page)).toHaveText('The next card.')
})

/**
 * UX-12 item 5 (D-1113). Red-proofs, each against this file alone: no provider (no link); the scroll left out (the picture is
 * not at the top); the marking never cleared.
 */
test('«image N» in the text goes to picture N and marks it for a moment; his text is still his text', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const body = 'Entry on image 1, the retest is image 2 (عکس3), and image 4 is not there.'
  const { ids } = await notes(page, 'Read links', [['09:00', body]])
  await attachPictures(page, ids[0] ?? '', [[1000, 900], [1000, 900], [1000, 900]])
  await page.reload()
  await unfoldAll(page)
  await expect(page.locator('[data-prose] [data-picture-ref]'), 'the feed links nothing').toHaveCount(0)
  await row(page, 'Entry on').locator('time').first().click()
  const links = readText(page).locator('[data-picture-ref]')
  await expect(links).toHaveText(['image 1', 'image 2', 'عکس3'])
  // A link wraps his characters and adds none: the marks' offsets are counted in what is drawn.
  expect(await readText(page).evaluate((text) => text.textContent)).toBe(body)

  const top = (at: number): Promise<number> => readScreen(page).evaluate((dialog, index) => {
    const pageTop = dialog.querySelector('[data-read-page]')?.getBoundingClientRect().top ?? Number.NaN
    return Math.round((dialog.querySelector(`[data-read-shot="${String(index)}"]`)?.getBoundingClientRect().top ?? Number.NaN) - pageTop)
  }, at)
  const marked = readScreen(page).locator('[data-picture-marked]')
  await expect.poll(() => top(1), 'far below the page’s top').toBeGreaterThan(400)
  await links.nth(1).click()
  await expect(marked).toHaveAttribute('data-read-shot', '1')
  expect(Math.abs(await top(1))).toBeLessThanOrEqual(16)
  await expect(marked, 'gone by itself').toHaveCount(0, { timeout: 5_000 })

  // By the keyboard too: Tab reaches it, Enter presses it, and the keyboard stays on it.
  await readText(page).evaluate((text) => { text.scrollIntoView({ block: 'start' }) })
  await links.nth(2).focus()
  await page.keyboard.press('Enter')
  await expect(marked).toHaveAttribute('data-read-shot', '2')
  await expect(links.nth(2)).toBeFocused()
})

test('on a narrow screen no picture has a smaller size, and nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  const { ids } = await notes(page, 'Read narrow', [['09:00', 'A capture.']])
  await attachPictures(page, ids[0] ?? '', [[693, 502]])
  await page.reload()
  await unfoldAll(page)
  await row(page, 'A capture.').locator('time').first().click()
  const shot = readScreen(page).locator('[data-read-shot="0"]')
  await expect.poll(async () => Math.round((await shot.locator('img').boundingBox())?.width ?? 0)).toBeGreaterThan(200)
  await expect(shot.locator('button').first()).toHaveAttribute('aria-disabled', 'true')
  expect(await readScreen(page).locator('[data-read-page]').evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0)
})

test('a mark set on selected words is stored, and the feed shows it', async ({ page }) => {
  const { accountId } = await notes(page, 'Read mark', [['09:00', 'Higher low here.']])
  await page.reload()
  await unfoldAll(page)

  await row(page, 'Higher low here.').locator('time').first().click()
  const bold = readScreen(page).locator('[data-mark-bold]')
  await expect(bold, 'nothing selected, nothing to format').toBeDisabled()

  await readText(page).evaluate((text) => {
    const words = text.firstChild
    if (words === null) throw new Error('the text has no words')
    const range = document.createRange()
    range.setStart(words, 0)
    range.setEnd(words, 'Higher low'.length)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
  })
  await expect(bold).toBeEnabled()
  const saved = page.waitForResponse((response) => response.url().endsWith('/marks') && response.request().method() === 'PUT')
  await bold.click()
  expect((await saved).status()).toBe(200)
  await expect(bold).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await dialogClosed(page)

  // In the feed, as it is stored — and still there after a reload.
  const { today } = todayAndYesterday()
  const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { cards: { body_marks: unknown }[] }
  expect(day.cards[0]?.body_marks).toEqual([{ start: 0, end: 10, bold: true }])
  await page.reload()
  await unfoldAll(page)
  const mark = row(page, 'Higher low here.').locator('[data-prose] [data-mark]')
  await expect(mark).toHaveText('Higher low')
  await expect(mark).toHaveCSS('font-weight', '600')
})
