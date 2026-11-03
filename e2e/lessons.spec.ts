import { expect, test, type Page } from '@playwright/test'

import type { Lesson } from '../shared/schemas/lesson.ts'
import { dialogClosed, openADay } from './helpers.ts'
import { accountOnPage, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **«درس‌ها», as he reaches it** (MENTOR-1A, D-916 … D-918): from the sidebar to the library; the suggested lessons in
 * one press, as drafts; a mentor's chip narrows the list; «فعال کردن» on a draft is one press; and a #note's «…» →
 * «تبدیل به درس» opens the form with its words, saved as a lesson that names the card. The library is the journal's, and
 * this shard's journal is shared with every other spec in it and kept between runs, so the spec reads the server rather
 * than assuming an empty library, and puts back the draft it activated.
 */
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Journal navigation' })
const lessons = async (page: Page): Promise<Lesson[]> => ((await (await page.request.get('/api/lessons')).json()) as { lessons: Lesson[] }).lessons
const JEFF = 'Jeff Holden (SMB)'

test('the library: the suggested lessons as drafts, a mentor’s chip, a draft made active, and a #note made a lesson', async ({ page }, info) => {
  await openADay(page, 'Lessons')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const body = `Breathe, then decide — ${info.project.name} ${String(Date.now())}`
  const note = await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, occurred_at: `${today}T10:00:00+03:30`, body })

  await sidebar(page).getByRole('link', { name: 'Lessons', exact: true }).click()
  await expect(sidebar(page).getByRole('link', { name: 'Lessons', exact: true })).toHaveAttribute('aria-current', 'page')

  // The suggested lessons, one press: from the empty page's own button when the library is empty, else from «Import…».
  if ((await lessons(page)).length === 0) {
    await page.locator('[data-lessons-empty] [data-lesson-seeds]').click()
  } else {
    await page.locator('[data-lesson-import-open]').click()
    await page.getByRole('dialog').locator('[data-lesson-seeds]').click()
    await expect(page.locator('[data-lesson-import-done]')).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).last().click()
    await dialogClosed(page)
  }
  await expect.poll(async () => (await lessons(page)).filter((lesson) => lesson.mentor === JEFF).length).toBe(15)

  // His mentor's chip, and the drafts: only Jeff Holden's drafts are listed.
  await page.locator(`[data-chips="lesson-mentor"] [data-chip="${JEFF}"]`).click()
  await page.locator('[data-chips="lesson-status"] [data-chip="DRAFT"]').click()
  const rows = page.locator('[data-lesson-list] > li')
  await expect(rows.first()).toBeVisible()
  for (const text of await rows.locator('[data-lesson-mentor-kind]').allInnerTexts()) expect(text).toContain(JEFF)
  await expect(page.locator('[data-lesson-list] > li[data-lesson-status="DRAFT"]')).toHaveCount(await rows.count())

  // «Make active», one press: the draft leaves the drafts' list and the server holds it ACTIVE.
  const first = rows.first()
  const id = await first.getAttribute('data-lesson-id')
  if (id === null) throw new Error('a lesson row names its lesson')
  await first.locator('[data-lesson-activate]').click()
  await expect(page.locator(`[data-lesson-id="${id}"]`)).toHaveCount(0)
  await expect.poll(async () => (await lessons(page)).find((lesson) => lesson.id === id)?.status).toBe('ACTIVE')
  expect((await page.request.put(`/api/lessons/${id}/status`, { data: { status: 'DRAFT' } })).ok()).toBe(true) // put back for the next run

  // A #note's «…» → «Make it a lesson»: the form opens with its words, says it came from a card, and saves the lesson.
  await page.goto(`/#/accounts/${accountId}/${today.slice(0, 7)}?day=${today}`)
  const card = page.locator(`li[data-card-id="${note.id}"]`)
  await card.locator('[data-card-chip]').hover()
  await card.locator('[data-card-menu]').click()
  await page.locator('[data-card-lesson]').click()
  const form = page.locator('[data-lesson-form="promote"]')
  await expect(form.locator('[data-lesson-text]')).toHaveValue(body)
  await expect(form.locator('[data-lesson-from]')).toBeVisible()
  await expect(page.locator('[data-lesson-save]')).toBeDisabled() // a strength or a weakness is his to say
  await form.locator('[data-chips="lesson-polarity"] [data-chip="STRENGTH"]').click()
  await page.locator('[data-lesson-save]').click()
  await dialogClosed(page)
  await expect.poll(async () => (await lessons(page)).find((lesson) => lesson.text_fa === body)).toMatchObject({
    from_card_id: note.id, mentor: 'خودم', source_kind: 'OWN_JOURNAL', polarity: 'STRENGTH', status: 'ACTIVE',
  })
})
