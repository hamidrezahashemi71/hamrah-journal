import { expect, test } from '@playwright/test'

import { accountByApi, openDayOf } from './account-api.ts'
import { todayAndYesterday } from './journal-api.ts'

/**
 * **«آیین پیش‌بازار» — the journey, once, on the keyboard** (SMB7-C, S3, S5; UI_DESIGN_SYSTEM §9 S3 "the full keyboard
 * path in a spec"). The cross-process part a unit cannot hold: offered on today's tab and never opened by itself, the
 * day's 1 / 2 / 3 the flow's own inside it, Esc keeping his place, the three writes reaching the journal — his call, the
 * No-Trade #note, the finish — each once, and the finished line the journal's after a reload. S1's fallback (no prep
 * card on a test journal): the three calls straight away. The rules themselves are `flow.test.ts`'s; one project, by
 * scope-warden's ruling — the RTL arrows are SMB7-B's spec's and the flow's unit test's.
 *
 * Red-proof, against this file alone: `routineDraw` answering FLOW without his press — "never opened by itself" failed
 * at its first assertion.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

test('offered, never opened by itself; the keys through the fallback flow; written once; its line after a reload', async ({ page }, info) => {
  test.skip(info.project.name !== 'e2e', 'one journey, one project (scope-warden, SMB7-C)')
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Routine journey', NO_RULES)
  const sent: string[] = []
  page.on('request', (request) => { if (request.method() !== 'GET') sent.push(`${request.method()} ${new URL(request.url()).pathname}`) })
  await openDayOf(page, accountId, today)

  const offer = page.locator('[data-routine="offer"]')
  const flow = page.locator('[data-routine="flow"]')
  const start = offer.locator('[data-routine-start]')
  const captionEnd = page.locator('[data-caption-end]')
  await expect(offer).toBeVisible()
  await expect(flow).toHaveCount(0)
  expect(sent).toEqual([])

  // UX-11 item 20 (D-1081): the offer at the date row's far end, on the date's own line — and quiet on a test account,
  // which has no login and so no 10:30 the journal can name.
  await expect(captionEnd.locator('[data-routine="offer"]')).toHaveCount(1)
  await expect(offer).toHaveAttribute('data-routine-weight', 'quiet')
  const date = await page.getByText(/^\d{1,2} [A-Z][a-z]{2} · /).boundingBox()
  const line = await offer.boundingBox()
  if (date === null || line === null) throw new Error('not laid out')
  expect(Math.abs((line.y + line.height / 2) - (date.y + date.height / 2)), 'on the date’s row').toBeLessThan(4)
  expect(line.x, 'at its far end — the right of an LTR page').toBeGreaterThan(date.x + date.width)

  await start.click()
  await expect(flow).toHaveAttribute('data-routine-step', 'BEFORE_CHART')
  await expect(flow).toBeFocused()
  await expect(captionEnd.locator('[data-routine]'), 'the flow among the top rows, the caption’s end empty').toHaveCount(0)
  // No identity yet: an invitation, and the step goes on.
  await expect(flow.locator('[data-routine-identity="missing"]')).toBeVisible()
  await page.keyboard.press('1')
  await expect(flow).toHaveAttribute('data-routine-step', 'STRUCTURE')
  await expect(flow).toContainText('No automatic prep today')
  await page.keyboard.press('3') // range: no strength asked
  await expect(flow).toHaveAttribute('data-routine-step', 'SCENARIOS')
  await expect(flow.locator('[data-routine-no-trade="line"]')).toHaveValue('No-Trade: mid-range / against the day / after an E-Gap')

  // Esc folds it back to the row, his place kept; the digits never opened a card form behind it.
  await page.keyboard.press('Escape')
  await expect(flow).toHaveCount(0)
  await expect(start).toHaveText('Continue routine')
  await expect(start).toBeFocused()
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(flow).toHaveAttribute('data-routine-step', 'SCENARIOS')

  await page.keyboard.press('1') // the No-Trade line, written
  await expect(flow).toHaveAttribute('data-routine-step', 'MORNING')
  await page.keyboard.press('2') // no morning card
  await expect(flow).toHaveAttribute('data-routine-step', 'SILENCE')
  await page.keyboard.press('2') // the silence skipped: the finish
  const done = page.locator('[data-routine="done"]')
  await expect(done).toHaveText(/Pre-market routine done — \d\d:\d\d · skipped: morning card, five minutes of silence/)
  await expect(captionEnd.locator('[data-routine="done"]')).toHaveCount(1)
  await expect(offer).toHaveCount(0)
  const day = `/api/routine/accounts/${accountId}/days/${today}`
  expect(sent).toEqual([`POST /api/day-context/accounts/${accountId}/days/${today}`, `POST ${day}/no-trade`, `POST ${day}/finish`])
  await expect(page.getByText('No-Trade: mid-range / against the day / after an E-Gap')).toBeVisible()

  // The journal's, not the page's: after a reload the line stands and nothing offers the routine again.
  await page.reload()
  await expect(done).toBeVisible()
  await expect(offer).toHaveCount(0)
  await expect(flow).toHaveCount(0)
})
