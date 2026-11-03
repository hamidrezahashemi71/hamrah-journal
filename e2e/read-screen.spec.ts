import { expect, test, type Locator, type Page } from '@playwright/test'

import { dialogClosed, openADay, readScreen, unfoldAll } from './helpers.ts'
import { accountOnPage, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **The read screen** (READ-1, owner's rulings of 2026-11-02): a click on a card's surface opens it to READ, full-screen;
 * ←/→ walk the day in the feed's own order — a card, then the cards drawn under it, each on its own screen and never
 * inline, the meta line saying how many (ruling (c)); Esc gives the page back where it was; a mark set with the bar on
 * selected words is stored, and the feed shows it (ruling (a)). Both projects run it, so both directions: on a
 * right-to-left page the next card is ←.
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
