import { expect, test, type Locator, type Page } from '@playwright/test'

import { dayFacts } from '../server/domain/day-review/facts.ts'
import type { CarryOver, DayReview, DayReviewAnswers, DayReviewView } from '../shared/schemas/day-review.ts'
import { NO_STAMP_INPUT } from '../shared/trade-stamps/stamps.ts'
import { openADay, toastOf } from './helpers.ts'
import { accountOnPage, todayAndYesterday } from './journal-api.ts'

/**
 * **The day's `#review`, pressed through the browser** (DAY-REVIEW-1, D-541).
 *
 * The first half is the real answer of a journal with no terminal — the e2e run has none (D-241): the review is not
 * offered, **the reason is on screen, and nothing is written**. That is the gate, end to end, on the one side an e2e
 * run can reach; the other side — a reconciled, closed day saved and frozen — is `day-review.integration.test.ts`'s,
 * against a stand-in connector.
 *
 * The second half answers the review's routes in the browser, as `reconcile.spec.ts` answers the badge's, because what
 * is under test there is the screen: the form opens on the computed facts, **a draft survives a reload, a failed save
 * keeps the text**, the saved block shows his answers, «changed after review» offers the snapshot again, and «one
 * thing for tomorrow» is shown once.
 */
const FACTS = dayFacts({
  day: '2026-10-12', cards: [], settling: [], recorded: [], recordedSettling: [], firstLegs: [], linkedPlans: [], analyses: [], members: [], closedPlanIds: [],
  setups: [], instruments: [], aiSources: [], alerts: [], lock: null, settings: { allowed_from_minute: null, allowed_to_minute: null }, contexts: [],
  // Two moods (FIELD-1F): the review freezes the sequence, read-only.
  moods: [{ mood: 'CALM', at: '2026-10-12T05:05:00.000Z', note: 'خواب خوب' }, { mood: 'IMPATIENT', at: '2026-10-12T09:12:00.000Z', note: null }],
  // A news day (WRAP-2): the review freezes it as «روز خبر», at his time.
  news: { state: 'known', events: [{ value_id: '1', name: 'CPI', code: 'cpi', currency: 'USD', at_broker_unix: 0, at: '2026-10-12T16:00:00+03:30', ignored: false, importance: 'HIGH' }] },
  levelMoves: {},
  stamps: NO_STAMP_INPUT,
  dayEnd: null,
})

test('a day with no terminal is not offered a review: the reason is shown and nothing is written', async ({ page }) => {
  await openADay(page, 'Review gate')
  const { today } = todayAndYesterday()

  await expect(page.locator('[data-review-refused="clock-unknown"]')).toContainText('No review yet: the broker’s clock has not been measured for this account.')
  await expect(page.locator('[data-review-offer]')).toHaveCount(0)
  await expect(page.locator('[data-day-review]')).toHaveCount(0)

  const stored = (await (await page.request.get(`/api/day-review/accounts/${accountOnPage(page)}/days/${today}`)).json()) as DayReviewView
  expect(stored).toMatchObject({ review: null, snapshot: null, snapshots_n: 0, ended: null })
  // And the server refuses the write itself, whatever a screen might send.
  const forced = await page.request.post(`/api/day-review/accounts/${accountOnPage(page)}/days/${today}`, { data: { best: '', mistake: '', tomorrow: '', discipline: null } })
  expect(forced.status()).toBe(409)

  // --- «Export for AI» is one press, and says what it did: this day holds no card, so nothing is written for it.
  // (The e2e journal exports inside its own data folder — `resolveExportRoot` — never into his.)
  await page.locator('[data-export-day]').click()
  await expect(page.locator('[data-export-answer="written"]')).toContainText('Exported: 0 days written, 1 with no cards.')
  // Nothing written, so no folder to open.
  await expect(page.locator('[data-export-open]')).toHaveCount(0)
})

/**
 * **«باز کردن پوشه» after a written export** (WRAP-1 item 2, D-544). The export and the opener are answered in the
 * browser: the page sends the day — never a path — and a folder the server refused to open is said out loud.
 */
test('a written export offers its folder, and sends the day, not a path', async ({ page }) => {
  await openADay(page, 'Open the export folder')
  const { today } = todayAndYesterday()
  const asked: unknown[] = []
  await page.route('**/api/day-review/**', async (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname.endsWith('/export')) return route.fulfill({ json: { ok: true, written: [`FeneFX\\${today}`], skipped: [] } })
    if (pathname.endsWith('/open-folder')) {
      asked.push(route.request().postDataJSON())
      return route.fulfill({ json: asked.length === 1 ? { ok: true } : { ok: false, error: 'nothing has been exported there yet' } })
    }
    return route.fallback()
  })

  await page.locator('[data-export-day]').click()
  const open = page.getByRole('button', { name: 'Open folder' })
  await open.click()
  await expect.poll(() => asked).toEqual([{ day: today }])
  await expect(page.getByRole('alert')).toHaveCount(0)

  await open.click()
  await expect(page.getByRole('alert')).toContainText('The folder was not opened: nothing has been exported there yet')
})

/*
 * The review's journey, one test until FLAKY-3 (D-1010): it ran at 21 of its 30 s in a green gate and 34–38 in a slow
 * one, so it was split at its "and"s — the draft and its reload, the failed save and the one taken, the snapshot taken
 * again. Each part opens its own day on the same stubbed review routes.
 */
interface ReviewStub { view: DayReviewView; carry: CarryOver | null; saves: number }
const CARRIED: CarryOver = { review_id: '00000000-0000-4000-8000-000000000001', day: '2026-10-11', text: 'فقط SP2L' }

async function reviewDay(page: Page, name: string, stub: Pick<ReviewStub, 'carry' | 'saves'>): Promise<{ today: string; stub: ReviewStub }> {
  await openADay(page, name)
  const { today } = todayAndYesterday()
  const accountId = accountOnPage(page)
  const state: ReviewStub = {
    view: { review: null, snapshot: null, snapshots_n: 0, changed_after_review: false, ended: true, previous_tomorrow: { day: '2026-10-11', text: 'فقط SP2L' }, draft: null },
    ...stub,
  }
  const reviewOf = (answers: DayReviewAnswers): DayReview => ({
    id: '00000000-0000-4000-8000-000000000002', account_id: accountId, day: today, ...answers, tomorrow_seen_at: null,
    created_at: '2026-10-13T09:30:00+03:30', updated_at: '2026-10-13T09:30:00+03:30', best_from_draft: 0, mistake_from_draft: 0, tomorrow_from_draft: 0,
  })
  await page.route('**/api/day-review/**', async (route) => {
    const { pathname } = new URL(route.request().url())
    const method = route.request().method()
    if (pathname.endsWith('/carry-over')) return route.fulfill({ json: { carry_over: state.carry } })
    if (pathname.endsWith('/seen')) { state.carry = null; return route.fulfill({ json: { seen: true } }) }
    if (pathname.endsWith('/preview')) return route.fulfill({ json: { offered: true, facts: FACTS } })
    if (pathname.endsWith('/export')) return route.fulfill({ json: { ok: true, written: [], skipped: [] } })
    if (pathname.endsWith('/snapshots')) { state.view = { ...state.view, changed_after_review: false, snapshots_n: 2 }; return route.fulfill({ status: 201, json: state.view }) }
    if (method === 'POST') {
      // The first save fails, as a full disk would; the second is taken.
      if ((state.saves += 1) === 1) return route.fulfill({ status: 500, json: { error: 'internal error' } })
      const review = reviewOf(route.request().postDataJSON() as DayReviewAnswers)
      state.view = { ...state.view, review, snapshots_n: 1, snapshot: { id: '00000000-0000-4000-8000-000000000003', review_id: review.id, taken_at: review.created_at, app_commit: null, journal_minor: 1_000_000, mt5_minor: 1_000_000, facts: FACTS } }
      return route.fulfill({ status: 201, json: state.view })
    }
    return route.fulfill({ json: state.view })
  })
  await page.reload()
  return { today, stub: state }
}

/** The four answers, typed as he would — the part each test after the first starts from. */
async function answer(page: Page): Promise<Locator> {
  await page.locator('[data-review-offer]').click()
  const form = page.locator('[data-review-form]')
  await form.getByLabel('Best thing today').fill('منتظر ستاپ ماندم')
  await form.getByLabel('Discipline, 1 to 5').selectOption('4')
  await form.getByLabel('Biggest mistake').fill('استاپ را جابه‌جا کردم')
  await form.getByLabel('One thing for tomorrow').fill('فقط SP2L')
  return form
}

test('a review is written from a draft that survives a reload', async ({ page }) => {
  const { stub } = await reviewDay(page, 'Review form', { carry: CARRIED, saves: 0 })

  // --- «One thing for tomorrow», from the review before: shown until he closes it, and then never again.
  const carried = page.locator('[data-carry-over]')
  await expect(carried).toContainText('One thing for today, from the review of 2026-10-11: فقط SP2L')
  await carried.getByRole('button', { name: 'Got it' }).click()
  await expect(carried).toHaveCount(0)

  // --- Offered: the form opens on the day's computed facts, and on what he set himself the day before.
  await page.locator('[data-review-offer]').click()
  const form = page.locator('[data-review-form]')
  await expect(form.locator('[data-review-facts]')).toContainText('not measured')
  // Every version since v2 keeps its context row, and v3 adds the day's news (WRAP-2; the data-integrity review's catch).
  await expect(form.locator('[data-review-fact="context"]')).toContainText('Not set')
  await expect(form.locator('[data-review-fact="news"]')).toContainText('CPI 16:00')
  // v5 (FIELD-1F) adds the day's moods: one read-only line, the sequence in order, each at his time.
  await expect(form.locator('[data-review-fact="mood"]')).toHaveText(/^MoodCalm\/focused \d\d:\d\d → Impatient \d\d:\d\d$/)
  await expect(form.locator('[data-review-previous]')).toContainText('Set on 2026-10-11 for the next day: فقط SP2L')
  await form.getByLabel('Best thing today').fill('منتظر ستاپ ماندم')
  await form.getByLabel('Discipline, 1 to 5').selectOption('4')

  // --- Nothing is lost: a reload, and the draft is back in the boxes. Nothing has been saved.
  await page.reload()
  await expect(page.locator('[data-carry-over]')).toHaveCount(0)
  await page.locator('[data-review-offer]').click()
  await expect(form.getByLabel('Best thing today')).toHaveValue('منتظر ستاپ ماندم')
  await expect(form.getByLabel('Discipline, 1 to 5')).toHaveValue('4')
  expect(stub.saves).toBe(0)
})

/**
 * **The review's Save, always in reach** (UX-11 item 23, D-1066): the form is in the page, so the window is what scrolls,
 * and its action row sticks to the window's foot — Save in view beside the first answer — and, scrolled to the end, the
 * form's last part ends above the row: nothing is hidden under it. Its buttons keep their side and order (Save first).
 */
test('the review’s Save stays at the window’s foot while the day scrolls, and the last field ends above it', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 420 })
  await reviewDay(page, 'Review action row', { carry: null, saves: 0 })
  await page.locator('[data-review-offer]').click()
  const form = page.locator('[data-review-form]')
  const row = form.locator('[data-action-row]')
  const save = row.getByRole('button', { name: 'Save review', exact: true })
  const close = row.getByRole('button', { name: 'Close', exact: true })

  const first = form.getByLabel('Best thing today')
  await first.evaluate((element) => { element.scrollIntoView({ block: 'center' }) })
  await expect(first).toBeInViewport()
  const formBox = await form.boundingBox()
  if (formBox === null) throw new Error('the review form is not laid out')
  expect(formBox.y + formBox.height, 'the form really runs past the window').toBeGreaterThan(420)
  await expect(save).toBeInViewport()
  const stuck = await row.boundingBox()
  if (stuck === null) throw new Error('the action row is not laid out')
  expect(Math.abs(stuck.y + stuck.height - 420), 'at the window’s foot').toBeLessThanOrEqual(1)

  // Save first, Close after it, on one line — where they always were.
  const [saveBox, closeBox] = [await save.boundingBox(), await close.boundingBox()]
  if (saveBox === null || closeBox === null) throw new Error('a button is not laid out')
  expect(Math.abs(saveBox.y - closeBox.y), 'one line').toBeLessThanOrEqual(1)
  expect(await row.evaluate((element) => [...element.querySelectorAll('button')].map((button) => button.textContent))).toEqual(['Save review', 'Close'])

  // Scrolled to the end: the part of the form above the row ends above it.
  await page.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight) })
  const above = row.locator('xpath=preceding-sibling::*[1]')
  const [aboveBox, rowBox] = [await above.boundingBox(), await row.boundingBox()]
  if (aboveBox === null || rowBox === null) throw new Error('the form’s end is not laid out')
  expect(aboveBox.y + aboveBox.height, 'nothing under the row').toBeLessThanOrEqual(rowBox.y + 0.5)
})

test('a failed save keeps the text on screen, the next is taken, and the review shows its answers', async ({ page }) => {
  const { today } = await reviewDay(page, 'Review save', { carry: null, saves: 0 })
  const form = await answer(page)

  // --- 120 characters, counted as he types; one over and the save is not offered.
  await form.getByLabel('Biggest mistake').fill('x'.repeat(121))
  await expect(form.getByRole('button', { name: 'Save review' })).toBeDisabled()
  await form.getByLabel('Biggest mistake').fill('استاپ را جابه‌جا کردم')
  await form.getByLabel('One thing for tomorrow').fill('فقط SP2L')

  // --- A failed save keeps the text on screen and says so; the next one is taken (Ctrl+Enter, as on a card).
  await form.getByLabel('One thing for tomorrow').press('Control+Enter')
  await expect(toastOf(page, 'day-review')).toHaveCount(1)
  await expect(toastOf(page, 'day-review')).toContainText('The review was not saved. Your answers are still here.')
  await expect(form.getByLabel('Best thing today')).toHaveValue('منتظر ستاپ ماندم')
  await form.getByRole('button', { name: 'Save review' }).click()

  const review = page.locator(`[data-day-review="${today}"]`)
  await expect(review).toContainText('Review of the day')
  await expect(review.locator('[data-review-answer="best"]')).toHaveText('منتظر ستاپ ماندم')
  await expect(review.locator('[data-review-answer="mistake"]')).toHaveText('استاپ را جابه‌جا کردم')
  await expect(review.locator('[data-review-answer="tomorrow"]')).toHaveText('فقط SP2L')
  await expect(review).toContainText('Discipline 4/5')
  await expect(form).toHaveCount(0)
  // It is not a card: the day's list of cards does not hold it.
  await expect(page.locator('ol > li')).toHaveCount(0)

  // --- The draft went with the save: opened again after a reload, the block is the saved one.
  await page.reload()
  await expect(review.locator('[data-review-answer="best"]')).toHaveText('منتظر ستاپ ماندم')
})

test('a card edited after the review says so, and one press takes the snapshot again', async ({ page }) => {
  const { today, stub } = await reviewDay(page, 'Review again', { carry: null, saves: 1 }) // the save is taken at once
  const form = await answer(page)
  await form.getByRole('button', { name: 'Save review' }).click()
  const review = page.locator(`[data-day-review="${today}"]`)
  await expect(review).toContainText('Review of the day')

  // --- A card of the day edited afterwards: said, with one press to take the snapshot again. The old one is kept.
  stub.view = { ...stub.view, changed_after_review: true }
  await page.reload()
  await expect(review.locator('[data-review-changed]')).toContainText('Changed after review')
  await review.locator('[data-review-again]').click()
  await expect(review.locator('[data-review-changed]')).toHaveCount(0)
  await expect(review).toContainText('2 snapshots kept')
})

test('a close and a snapshot the journal refuses are said, and what they were for stays up (DS-2 item 00)', async ({ page }) => {
  await openADay(page, 'Review refused')
  const { today } = todayAndYesterday()
  const accountId = accountOnPage(page)
  const review: DayReview = {
    id: '00000000-0000-4000-8000-000000000012', account_id: accountId, day: today, best: 'صبر', mistake: '—', tomorrow: 'فقط SP2L', discipline: 4,
    tomorrow_seen_at: null, created_at: '2026-10-13T09:30:00+03:30', updated_at: '2026-10-13T09:30:00+03:30', best_from_draft: 0, mistake_from_draft: 0, tomorrow_from_draft: 0,
  }
  const view: DayReviewView = {
    review, snapshots_n: 1, changed_after_review: true, ended: true, previous_tomorrow: null, draft: null,
    snapshot: { id: '00000000-0000-4000-8000-000000000013', review_id: review.id, taken_at: review.created_at, app_commit: null, journal_minor: 1_000_000, mt5_minor: 1_000_000, facts: FACTS },
  }
  const carry: CarryOver = { review_id: '00000000-0000-4000-8000-000000000011', day: '2026-10-11', text: 'فقط SP2L' }
  await page.route('**/api/day-review/**', async (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname.endsWith('/carry-over')) return route.fulfill({ json: { carry_over: carry } })
    if (pathname.endsWith('/seen') || pathname.endsWith('/snapshots')) return route.fulfill({ status: 500, json: { error: 'internal error' } })
    return route.fulfill({ json: view })
  })
  await page.reload()

  const carried = page.locator('[data-carry-over]')
  await carried.getByRole('button', { name: 'Got it' }).click()
  await expect(toastOf(page, 'carry-over')).toHaveAttribute('data-toast-tone', 'error')
  await expect(toastOf(page, 'carry-over')).toContainText('This was not closed. Try again.')
  await expect(carried).toHaveCount(1)

  const block = page.locator(`[data-day-review="${today}"]`)
  await block.locator('[data-review-again]').click()
  await expect(toastOf(page, 'day-review-again')).toHaveAttribute('data-toast-tone', 'error')
  await expect(toastOf(page, 'day-review-again')).toContainText('The snapshot was not taken again.')
  await expect(block.locator('[data-review-changed]')).toHaveCount(1)
})
