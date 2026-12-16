import { expect, test, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import type { Lesson } from '../shared/schemas/lesson.ts'
import { dialogClosed, openADay } from './helpers.ts'
import { accountOnPage, postCard, todayAndYesterday } from './journal-api.ts'
import { expectToolbarRows } from './toolbar-rows.ts'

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

/**
 * **His tags on a lesson** (TAG-2, D-1084, D-1085): a tag of the account, ticked on from a row's «…» — the cards' own
 * menu — shows as the cards' chip and is on the server; the tag filter beside «محرک» narrows to it and «No tag» leaves
 * it out; in the edit form the same «…» opens INSIDE the dialog (a modal's page is inert), in the window, Esc closes the
 * menu and never the form; unticked there and saved, the lesson carries it no more.
 */
test('a lesson’s tags: the row’s «…», the chip, the filter, and the form’s «…» inside its dialog', async ({ page }, info) => {
  await openADay(page, 'Lesson tags')
  const accountId = accountOnPage(page)
  const name = `L${String(Date.now()).slice(-6)}${info.project.name.slice(0, 3)}`
  const tag = (await (await page.request.post(`/api/accounts/${accountId}/tags`, { data: { name, colour: 'teal', emoji: null } })).json()) as { id: string }
  const text = `Tagged lesson ${info.project.name} ${String(Date.now())}`
  const made = await page.request.post('/api/lessons', { data: {
    text_fa: text, detail_fa: null, source_kind: 'OWN_JOURNAL', mentor: 'خودم', source_ref: null, triggers: [], polarity: 'STRENGTH', pinned: false,
    status: 'ACTIVE', from_card_id: null, from_day_review: null,
  } })
  const lesson = (await made.json()) as Lesson
  const carried = async (): Promise<string[]> => ((await (await page.request.get('/api/lesson-tags')).json()) as { by_lesson: Record<string, string[]> }).by_lesson[lesson.id] ?? []

  await sidebar(page).getByRole('link', { name: 'Lessons', exact: true }).click()
  const row = page.locator(`[data-lesson-id="${lesson.id}"]`)
  await row.locator('[data-card-menu]').click()
  await page.locator(`[data-card-menu-content] [data-tag-option="${name}"]`).click()
  // The pick closes the menu by itself (UX-13 item 1, his ruling) — the Esc after it replaced by the menu having closed.
  await expect(page.locator('[data-card-menu-content]')).toHaveCount(0)
  await expect(row.locator(`[data-lesson-tags] [data-tag="${name}"]`)).toBeVisible()
  await expect.poll(carried).toEqual([tag.id])

  // The filter beside «Trigger»: the tag narrows to its lessons; «No tag» leaves this one out.
  await page.locator('[data-lesson-tag-filter]').selectOption(tag.id)
  await expect(row).toBeVisible()
  for (const chips of await page.locator('[data-lesson-list] > li').all()) await expect(chips.locator(`[data-tag="${name}"]`)).toBeVisible()
  await page.locator('[data-lesson-tag-filter]').selectOption('NONE')
  await expect(row).toHaveCount(0)
  await page.locator('[data-lesson-tag-filter]').selectOption('')

  // The form: the same «…», drawn inside the modal and in the window; Esc closes the menu, the form stays.
  await row.locator('[data-lesson-edit]').click()
  const form = page.locator('[data-lesson-form="edit"]')
  await expect(form.locator(`[data-lesson-tags] [data-tag="${name}"]`)).toBeVisible()
  await form.locator('[data-lesson-form-tags] [data-card-menu]').click()
  const menu = page.locator('dialog [data-card-menu-content]')
  await expect(menu).toBeVisible()
  const box = await menu.boundingBox()
  const viewport = page.viewportSize()
  if (box === null || viewport === null) throw new Error('the menu and the window have a size')
  expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height).toBe(true)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(form).toBeVisible()
  await form.locator('[data-lesson-form-tags] [data-card-menu]').click()
  await page.locator(`dialog [data-card-menu-content] [data-tag-option="${name}"]`).click()
  // Closed by the pick: an Esc here would reach the form and ask the unsaved-edits question (UX-13 item 1).
  await expect(page.locator('dialog [data-card-menu-content]')).toHaveCount(0)
  await expect(form.locator('[data-lesson-tags]')).toHaveCount(0)
  await page.locator('[data-lesson-save]').click()
  await dialogClosed(page)
  await expect.poll(carried).toEqual([])
})

/**
 * **The page's own two presses take a row of their own in a narrow window** (UX-14 item 3, D-1199): at 390 px «درس جدید»
 * and «وارد کردن…» went 75 px past the window in English, 49 in Farsi. Under the bar's row there, on it at 1280 — in both
 * languages, and both projects run it, so both directions. The presses are there whatever the library holds.
 */
for (const language of ['en', 'fa'] as const) {
  test(`at 390 px its presses sit on a row under the bar's, at 1280 on the bar's, never a sideways scroll (${language})`, async ({ page }) => {
    const presses = [page.locator('[data-toolbar] [data-lesson-new]'), page.locator('[data-toolbar] [data-lesson-import-open]')]
    await page.addInitScript(([key, value]) => { window.localStorage.setItem(key, value) }, [LANGUAGE_STORAGE_KEY, language] as const)
    await page.setViewportSize({ width: 390, height: 800 })
    await page.goto('/#/lessons')
    await expectToolbarRows(page, presses, 'below')
    await page.setViewportSize({ width: 1280, height: 800 })
    await expectToolbarRows(page, presses, 'same')
  })
}
