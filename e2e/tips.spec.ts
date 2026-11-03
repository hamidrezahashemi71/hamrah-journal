import { expect, test } from '@playwright/test'

import type { Lesson } from '../shared/schemas/lesson.ts'
import { openADay } from './helpers.ts'
import { accountOnPage, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **A tip of the mentor, as he meets it** (MENTOR-1B; SMB7 item 3): a lesson tagged for a loss is active; a losing #result
 * is written; the day shows a tip under that #result's mood question; one press says «Useful»; the tip folds to «✓
 * Noted» and lands in the side column's «Today's useful tips»; a reload keeps both — the impression holds his answer.
 *
 * This shard's journal is shared with every spec in it and kept between runs, so the spec does not rely on what it
 * holds: the tip may be T2 (the first tip the journal ever shows, R2 — a T2-sourced lesson is made active here so that
 * rule can never silence the journey) or the loss's own lesson. Both are archived again at the end. T2-first itself is
 * pinned by `select-tip.test.ts`. The side column draws only where it fits (D-625): the window is wide here.
 */
test.use({ viewport: { width: 1480, height: 900 } })

test('a loss’s tip under its #result, one press «Useful», and the day’s useful tips beside the cards', async ({ page }, info) => {
  await openADay(page, 'Tips')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const stamp = `${info.project.name} ${String(Date.now())}`
  const made: string[] = []
  const lesson = async (over: Record<string, unknown>): Promise<Lesson> => {
    const response = await page.request.post('/api/lessons', {
      data: {
        detail_fa: null, source_kind: 'OWN_JOURNAL', mentor: 'Steenbarger', source_ref: null, triggers: ['AFTER_LOSS'], polarity: 'STRENGTH', pinned: false,
        status: 'ACTIVE', from_card_id: null, from_day_review: null, ...over,
      },
    })
    expect(response.status(), await response.text()).toBe(201)
    const written = (await response.json()) as Lesson
    made.push(written.id)
    return written
  }
  try {
    await journey()
  } finally {
    // Archived even when the journey fails: an active lesson left behind would make other specs' pages send a look.
    for (const id of made) await page.request.put(`/api/lessons/${id}/status`, { data: { status: 'ARCHIVED' } })
  }

  async function journey(): Promise<void> {
  const mine = await lesson({ text_fa: `Breathe, then decide — ${stamp}` })
  const t2 = await lesson({ text_fa: `Do not look at your P&L — ${stamp}`, source_ref: 'MENTOR_NOTES_SMB_7mistakes.md · T2 · WARN', triggers: [], polarity: 'WEAKNESS' })

  const result = await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, occurred_at: `${today}T10:00:00+03:30`, profit_minor: 0, loss_minor: 5_000 })
  // Written through the API, so nothing on the page announced it (the sync's are, by the guard's poll): open the day afresh.
  await page.goto(`/#/accounts/${accountId}/${today.slice(0, 7)}?day=${today}`)
  await page.reload()

  const slot = page.locator(`li[data-card-id="${result.id}"] [data-tip-slot="RESULT_MOOD"]`)
  const tip = slot.locator('[data-tip]')
  await expect(tip).toBeVisible()
  const words = await tip.locator('p').innerText()
  expect([mine.text_fa, t2.text_fa]).toContain(words)

  await tip.locator('[data-tip-answer="USEFUL"]').click()
  await expect(slot.locator('[data-tip-answered="USEFUL"]')).toBeVisible()
  const box = page.locator('[data-liked-tips-list]')
  await expect(box.locator('[data-liked-tip]', { hasText: words })).toBeVisible()

  await page.reload()
  await expect(page.locator(`li[data-card-id="${result.id}"] [data-tip-answered="USEFUL"]`)).toBeVisible()
  await expect(page.locator('[data-liked-tips-list] [data-liked-tip]', { hasText: words })).toBeVisible()
  }
})
