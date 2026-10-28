import { expect, test, type Page } from '@playwright/test'

import type { WaitTask } from '../shared/schemas/wait-task.ts'
import { localDay } from '../shared/time.ts'
import { WAIT_STORAGE_KEY } from '../client/features/wait/list.ts'
import { accountByApi, openDayOf } from './account-api.ts'

/**
 * **«فهرست انتظار»** (WAIT-1, D-785…): his journey — the list beside the day, folded until he opens it; «شروع» on the
 * top task, a quiet countdown that follows the wall clock, «تمام» and the task is gone; and on a narrow screen, one line
 * at the end of the sessions' row. The list is the journal's, and this shard's journal is shared with every other spec
 * in it, so the spec reads the top task from the server rather than assuming the seeds' order, and leaves no task under
 * way behind it.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const box = (page: Page) => page.locator('[data-wait-box]')

async function tasks(page: Page): Promise<WaitTask[]> {
  return ((await (await page.request.get('/api/wait-tasks')).json()) as { tasks: WaitTask[] }).tasks
}

/** Nothing left under way by an earlier attempt: the spec starts from a list with none. */
async function noneUnderWay(page: Page): Promise<void> {
  for (const task of (await tasks(page)).filter((one) => one.status === 'DOING')) await page.request.post(`/api/wait-tasks/${task.id}/skip`)
}

test('beside the day: opened from its rail, the top task started, counted down each minute, and done', async ({ page }) => {
  await page.setViewportSize({ width: 1330, height: 900 })
  await page.clock.install({ time: new Date() })
  await noneUnderWay(page)
  const top = (await tasks(page))[0]
  if (top === undefined) throw new Error('the journal holds the seeds')
  const accountId = await accountByApi(page, 'Waiting list', NO_RULES)
  await openDayOf(page, accountId, localDay())

  // Folded by default, under the sessions box and above the position feed.
  await expect(box(page)).toHaveAttribute('data-wait-box', 'folded')
  await box(page).getByRole('button', { name: 'Waiting list. Press to open.' }).click()
  await expect(box(page)).toHaveAttribute('data-wait-box', 'open')
  const [sessions, wait, feed] = await Promise.all(['[data-sessions-box]', '[data-wait-box]', '[data-position-feed]'].map(async (selector) => page.locator(selector).boundingBox()))
  expect(wait?.y ?? NaN).toBeGreaterThanOrEqual((sessions?.y ?? NaN) + (sessions?.height ?? NaN) - 0.5)
  expect(feed?.y ?? NaN).toBeGreaterThanOrEqual((wait?.y ?? NaN) + (wait?.height ?? NaN) - 0.5)
  expect(await page.evaluate((key) => window.localStorage.getItem(key), WAIT_STORAGE_KEY)).toBe('open')

  const first = box(page).locator('[data-wait-task]').first()
  await expect(first).toContainText(top.title)
  await box(page).locator('[data-wait-start]').click()
  await expect(first).toHaveAttribute('data-wait-task', 'DOING')
  await expect(first).toContainText(`${String(top.minutes)}′ left`)
  // Quiet: nothing in a colour of its own while it runs.
  expect(await first.evaluate((element) => getComputedStyle(element).color)).toBe(await page.locator('body').evaluate((element) => getComputedStyle(element).color))

  // The countdown reads the page's minute clock, which turns on the wall clock's minute: two minutes on, it has moved —
  // by one or two, as the start fell within its minute.
  await page.clock.runFor(120_000)
  await expect(first).toContainText(new RegExp(`^.*(${String(top.minutes - 1)}|${String(top.minutes - 2)})′ left`))

  await box(page).locator('[data-wait-done]').click()
  await expect(box(page).locator('[data-wait-task]').filter({ hasText: top.title })).toHaveCount(0)
  expect((await tasks(page)).some((task) => task.id === top.id)).toBe(false)
})

test('at 390 px, one line at the end of the sessions’ row: the top task, its minutes and «Start»', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await noneUnderWay(page)
  const top = (await tasks(page))[0]
  if (top === undefined) throw new Error('the journal holds the seeds')
  const accountId = await accountByApi(page, 'Waiting list narrow', NO_RULES)
  await openDayOf(page, accountId, localDay())

  await expect(box(page)).toHaveCount(0)
  const strip = page.locator('[data-header-row="sessions"] [data-wait-strip]')
  await expect(strip).toContainText(top.title)
  await expect(strip).toContainText(`${String(top.minutes)}′`)
  await expect(strip.locator('[data-wait-strip-action]')).toHaveAttribute('data-wait-strip-action', 'start')
  // The row keeps its one line: the strip is cut, never wrapped.
  const [row, line] = await Promise.all([page.locator('[data-header-row="sessions"]').boundingBox(), strip.boundingBox()])
  expect(line?.height ?? NaN).toBeLessThanOrEqual((row?.height ?? NaN) + 0.5)
})
