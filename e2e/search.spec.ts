import { randomUUID } from 'node:crypto'

import { expect, test, type Page } from '@playwright/test'

import { CARD_FILTER_STORAGE_KEY } from '../client/features/card-filter/storage.ts'
import type { Lesson } from '../shared/schemas/lesson.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { toastOf } from './helpers.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **«جست‌وجو» — one search for the journal, as he reaches it** (SEARCH-1 commit 5, D-1177, D-1178; the plan's §4, its four
 * journeys), against the real server, in both projects: Ctrl+K from a day and a word found across a spelling and a digit
 * set, the row landing on its card — through a day filter that hid it, in view, flashed, `card=` gone from the address —
 * Back to the same results, Esc to the day it began on; the magnifier from «درس‌ها» and a lesson found by its tag, landed
 * on and flashed; the bin never read, its card's address saying so, and `#tag` narrowing; the bar and the page at 390 and
 * 1280. Each case its own account; the lessons are the journal's, shared by every spec of the shard, so a lesson's words
 * and its tag are this run's own.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
/** Letters and digits of other scripts by code point, never literals (`no-locale-digits.test.ts`). */
const ARABIC_YEH = String.fromCodePoint(0x064a)
const FARSI_YEH = String.fromCodePoint(0x06cc)
const persian = (latin: string): string => [...latin].map((digit) => String.fromCodePoint(0x06f0 + Number(digit))).join('')
const stamp = (): string => String(Date.now()).slice(-5)

const field = (page: Page) => page.locator('[data-search-field]')
const row = (page: Page, id: string) => page.locator(`[data-search-row="${id}"]`)
const count = (page: Page) => page.locator('[data-search-count]')

async function tag(page: Page, accountId: string, name: string): Promise<string> {
  const response = await page.request.post(`/api/accounts/${accountId}/tags`, { data: { name, colour: 'teal', emoji: null } })
  expect(response.status(), await response.text()).toBe(201)
  return ((await response.json()) as { id: string }).id
}

test('Ctrl+K from a day finds a card of another day across spellings, lands on it through the filter, flashed; Back to the results, Esc home', async ({ page }) => {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Search from a day', NO_RULES)
  const digits = stamp()
  // «لیمیت» written with the Arabic «ي», and the price in Persian digits — he types the Persian «ی» and Latin digits.
  const written = `ل${ARABIC_YEH}م${ARABIC_YEH}ت`
  const typed = `ل${FARSI_YEH}م${FARSI_YEH}ت ${digits}`
  const card = await postCard(page, { account_id: accountId, kind: 'NOTE', day: yesterday, body: `Gold: ${written} at ${persian(digits)} after the sweep.` })
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'Nothing of that here.' })
  // The day's filter on «★ only», which hides the card: the landing clears it, as a feed line's press does (D-626).
  await page.goto('/')
  await page.evaluate(([key, id]) => { window.localStorage.setItem(key, JSON.stringify({ [id]: { kinds: [], tags: [], untagged: false, starred: true } })) }, [CARD_FILTER_STORAGE_KEY, accountId] as const)

  await openDayOf(page, accountId, today)
  await expect(page.locator('[data-card-filter]')).toHaveAttribute('data-card-filter', 'on')
  await page.keyboard.press('Control+k')
  await expect(page).toHaveURL(/#\/search/)
  await expect(field(page)).toBeFocused()
  await field(page).fill(typed)
  const found = row(page, card.id)
  await expect(found).toBeVisible()
  await expect(count(page)).toHaveText('1 found')
  await expect(found.locator('mark').first()).toHaveText(written)

  // ↓ from the field enters the list; Enter opens the row: its day, the filter cleared, the card in view and flashed
  // once, `card=` gone from the address.
  await field(page).press('ArrowDown')
  await expect(found).toBeFocused()
  await found.press('Enter')
  const landed = page.locator(`[data-card-id="${card.id}"]`)
  await expect(landed).toBeInViewport()
  await expect(landed).toHaveAttribute('data-flash', '')
  await expect(landed).not.toHaveAttribute('data-flash', '')
  await expect(page.locator('[data-card-filter]')).toHaveAttribute('data-card-filter', 'off')
  await expect(page).toHaveURL(new RegExp(`/accounts/${accountId}/${yesterday.slice(0, 7)}\\?day=${yesterday}$`))

  // Back: the results for the same words. Esc: the day it began on.
  await page.goBack()
  await expect(field(page)).toHaveValue(typed)
  await expect(row(page, card.id)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(new RegExp(`/accounts/${accountId}/${today.slice(0, 7)}\\?day=${today}$`))
})

test('the magnifier from «درس‌ها» finds a lesson by its tag and lands on its row, flashed', async ({ page }, info) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Search a lesson', NO_RULES)
  const name = `s${stamp()}${info.project.name.slice(-3)}`
  const tagId = await tag(page, accountId, name)
  // Its words do not hold the tag's name: it is found by the tag alone.
  const made = await page.request.post('/api/lessons', { data: {
    text_fa: `Wait for the close — ${info.project.name} ${String(Date.now())}`, detail_fa: null, source_kind: 'OWN_JOURNAL', mentor: 'خودم',
    source_ref: null, triggers: [], polarity: 'STRENGTH', pinned: false, status: 'ACTIVE', from_card_id: null, from_day_review: null,
  } })
  expect(made.ok(), await made.text()).toBe(true)
  const lesson = (await made.json()) as Lesson
  expect((await page.request.put(`/api/lessons/${lesson.id}/tags`, { data: { tag_ids: [tagId] } })).ok()).toBe(true)

  // The search reads the account he was on: his day first, then «درس‌ها» from the rail.
  await openDayOf(page, accountId, today)
  await page.getByRole('navigation', { name: 'Journal navigation' }).getByRole('link', { name: 'Lessons', exact: true }).click()
  await expect(page).toHaveURL(/#\/lessons$/)
  await page.locator('[data-search-open]').click()
  await expect(field(page)).toBeFocused()
  await field(page).fill(`#${name}`)
  await row(page, lesson.id).click()

  const landed = page.locator(`[data-lesson-id="${lesson.id}"]`)
  await expect(landed).toBeInViewport()
  await expect(landed).toHaveAttribute('data-flash', '')
  await expect(landed).not.toHaveAttribute('data-flash', '')
  await expect(page).toHaveURL(/#\/lessons$/)

  // An address naming a lesson the library no longer holds says so once, as a card's does (UX-14 item 4, D-1200).
  await page.goto(`/#/lessons?lesson=${randomUUID()}`)
  await expect(toastOf(page, 'lesson-gone').locator('[data-toast-text]')).toHaveText('That lesson is no longer in the list.')
  await expect(page).toHaveURL(/#\/lessons$/)
})

test('a card in the bin is never found, its address says it is gone, and #tag narrows to the cards that carry it', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Search the bin', NO_RULES)
  const word = `kw${stamp()}`
  const news = await tag(page, accountId, 'news')
  const tagged = await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: `${word} with the news.` })
  const plain = await postCard(page, { account_id: accountId, kind: 'PLAN', day: today, body: `${word} without a tag.` })
  const binned = await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: `${word} thrown away.` })
  expect((await page.request.put(`/api/cards/${tagged.id}/tags`, { data: { tag_ids: [news] } })).ok()).toBe(true)
  expect((await page.request.delete(`/api/cards/${binned.id}`)).ok()).toBe(true)

  await page.goto(`/#/search?account=${accountId}&q=${word}`)
  await expect(count(page)).toHaveText('2 found')
  await expect(row(page, tagged.id)).toBeVisible()
  await expect(row(page, plain.id)).toBeVisible()
  await expect(row(page, binned.id)).toHaveCount(0)

  await field(page).fill(`${word} #news`)
  await expect(count(page)).toHaveText('1 found')
  await expect(row(page, tagged.id)).toBeVisible()
  await expect(row(page, plain.id)).toHaveCount(0)

  // A row opened after its card went to the bin (an old address, Back): its day says so once, and the address lets it go.
  await page.goto(`/#/accounts/${accountId}/${today.slice(0, 7)}?day=${today}&card=${binned.id}`)
  await expect(toastOf(page, 'card-gone').locator('[data-toast-text]')).toHaveText('That card is no longer on this day.')
  await expect(page).toHaveURL(new RegExp(`\\?day=${today}$`))
})

for (const width of [390, 1280] as const) {
  test(`at ${String(width)}: the magnifier and the reload in view, the bar one row, the page without sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    const { today } = todayAndYesterday()
    const accountId = await accountByApi(page, 'Search at a width', NO_RULES)
    const word = `kw${stamp()}`
    // A long line: the snippet is cut on one line, never widening the page.
    const card = await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: `${word} ${'a long line of his words '.repeat(12)}` })

    await page.goto(`/#/search?account=${accountId}&q=${word}`)
    await expect(row(page, card.id)).toBeVisible()
    const controls = [page.locator('[data-toolbar] [data-back]'), page.locator('[data-search-open]'), page.locator('[data-reload]')]
    for (const control of controls) await expect(control).toBeInViewport()
    const centres = await Promise.all(controls.map(async (control) => {
      const box = await control.boundingBox()
      return box === null ? Number.NaN : box.y + box.height / 2
    }))
    expect(Math.max(...centres) - Math.min(...centres), 'the back step, the magnifier and the reload on one row').toBeLessThan(4)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no sideways scroll').toBe(true)
  })
}
