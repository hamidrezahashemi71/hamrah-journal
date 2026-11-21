import { expect, test, type Locator } from '@playwright/test'

import { CATEGORY_IDS } from '../client/features/settings/categories.ts'
import type { WaitTask } from '../shared/schemas/wait-task.ts'
import { localDay } from '../shared/time.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { goldPlan, postCard } from './journal-api.ts'
import { openSettings } from './helpers.ts'

/**
 * **UX-6A, what only a browser can show** (D-809 … D-815). Three tests, by scope-warden's cut: the logic is pinned in
 * unit tests (`day-status/summary.test.ts`, `dayStatusOpen.test.ts`, `design/icon-actions.test.ts`); here are the fold
 * across a reload, the names every button carries on the pages he uses, and the geometry the brief asked for. The
 * tooltip's hover and focus are here too — the client has no DOM test harness (D-034, D-784).
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

type Box = { x: number; y: number; width: number; height: number }
async function boxOf(locator: Locator, what: string): Promise<Box> {
  const box = await locator.boundingBox()
  if (box === null) throw new Error(`${what} has no box`)
  return box
}
const meets = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

test('«Day status» folds to one line of three facts, stays folded across a reload, and holds what stood above the day', async ({ page }) => {
  const accountId = await accountByApi(page, 'Day status', NO_RULES)
  await openDayOf(page, accountId, localDay())
  const header = page.locator('header[data-sticky-bar]')
  const status = page.locator('[data-day-status]')
  const toggle = page.getByRole('button', { name: 'Day status' })

  // Open on a fresh browser: the header's rows and the guard's strip, the strip no longer in the day's own panel.
  await expect(status).toHaveAttribute('data-day-status', 'open')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(status.locator('[data-balance-tile]')).toBeVisible()
  await expect(status.locator('[data-alert-strip]')).toBeVisible()
  await expect(page.getByRole('tabpanel').locator('[data-alert-strip]')).toHaveCount(0)
  // Items 3 and 2: «پلن‌های باز» is gone from the page (D-811); the sizing panel, when the guard draws it, is inside (D-810).
  await expect(page.getByRole('region', { name: /^Open plans/ })).toHaveCount(0)
  const openHeight = (await boxOf(header, 'the open header')).height

  await toggle.click()
  await expect(status).toHaveAttribute('data-day-status', 'folded')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(status.locator('[data-day-status-fact="context"]')).toHaveText('Structure —')
  await expect(status.locator('[data-day-status-fact="tomorrow"]')).toHaveText('Tomorrow: —')
  await expect(status.locator('[data-day-status-fact="news"]')).toHaveText(/^(No news|News: \?|News in \d+ min|News: in the window)$/)
  await expect(status.locator('[data-balance-tile]')).toBeHidden()
  // Hidden, never unmounted: the strip keeps recording what the guard says while he has it folded.
  await expect(status.locator('[data-alert-strip]')).toHaveCount(1)
  const folded = await boxOf(header, 'the folded header')
  expect(folded.height, 'folded, the header is the month and one line').toBeLessThan(openHeight - 100)
  expect((await boxOf(page.getByRole('tablist'), 'the calendar')).y, 'the day starts right under it').toBeLessThan(folded.y + folded.height + 24)

  await page.reload()
  await expect(status).toHaveAttribute('data-day-status', 'folded')
  await toggle.click()
  await page.reload()
  await expect(status).toHaveAttribute('data-day-status', 'open')
})

test('every button on the day, the accounts and Settings has a name — and none is a bare Edit or Delete', async ({ page }) => {
  const accountId = await accountByApi(page, 'Button names', NO_RULES)
  await postCard(page, goldPlan(accountId, localDay(), 439_000, 10))
  const sweep = async (where: string): Promise<void> => {
    const found = await page.locator('button:visible').evaluateAll((buttons) => buttons.map((button) => {
      const labelledBy = (button.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
      const name = [button.getAttribute('aria-label'), labelledBy, button.textContent, button.getAttribute('title')].map((part) => (part ?? '').trim()).find((part) => part !== '') ?? ''
      return { name, text: (button.textContent ?? '').trim(), html: button.outerHTML.slice(0, 120) }
    }))
    expect(found.length, `${where} has buttons`).toBeGreaterThan(3)
    expect(found.filter((one) => one.name === '').map((one) => one.html), `${where}: a button with no name`).toEqual([])
    expect(found.filter((one) => one.text === 'Edit' || one.text === 'Delete').map((one) => one.html), `${where}: a text Edit or Delete`).toEqual([])
  }

  await openDayOf(page, accountId, localDay())
  await expect(page.locator('ol > li')).toHaveCount(1)
  await expect(page.locator('[data-card-edit]')).toHaveAttribute('aria-label', 'Edit')
  await sweep('the day')
  await page.goto('/#/accounts')
  await expect(page.getByRole('button', { name: 'Edit' }).first()).toBeAttached()
  await sweep('the accounts')
  // Every Settings pane swept, not only the one the address lands on (UX-6B, D-819) — read from the nav's own list, so
  // «افزونه‌ها» (MOD-1, D-1058; added by FLAKY-4, D-1062) and any pane after it are never left out.
  for (const category of CATEGORY_IDS) {
    await openSettings(page, category, accountId)
    await sweep(`Settings › ${category}`)
  }
  await expect(page.locator('[data-settings="tags"]')).toHaveCount(0)
  await openSettings(page, 'journal', accountId)
  await expect(page.locator('[data-settings="tags"]')).toBeVisible()
})

test('a waiting task keeps its whole title while its icons show, the tag fields share one line, and a hint opens on hover and on focus', async ({ page }, testInfo) => {
  // --- The waiting list, beside the day (the side column draws at this width).
  await page.setViewportSize({ width: 1330, height: 900 })
  // One per project: the shard's list is shared, and both projects run this spec.
  const title = `Read the whole London open review before New York starts (${testInfo.project.name})`
  // The route answers the whole list; one left by an attempt that stopped half-way is taken off first.
  const listed = async (): Promise<WaitTask[]> => ((await (await page.request.get('/api/wait-tasks')).json()) as { tasks: WaitTask[] }).tasks.filter((one) => one.title === title)
  for (const old of await listed()) await page.request.delete(`/api/wait-tasks/${old.id}`)
  const added = await page.request.post('/api/wait-tasks', { data: { title, note: '', kind: 'STUDY', minutes: 10 } })
  expect(added.ok(), await added.text()).toBe(true)
  const [task] = await listed()
  if (task === undefined) throw new Error('the task was added')
  try {
    const accountId = await accountByApi(page, 'Wait geometry', NO_RULES)
    await openDayOf(page, accountId, localDay())
    const box = page.locator('[data-wait-box]')
    await box.getByRole('button', { name: 'Waiting list. Press to open.' }).click()
    const row = box.locator('li').filter({ has: page.locator('[data-wait-title]', { hasText: title }) })
    const titleBox = row.locator('[data-wait-title]')
    await expect(titleBox, 'the whole title, never an ellipsis').toHaveText(title)
    expect(await titleBox.evaluate((element) => element.scrollWidth <= element.clientWidth + 1), 'nothing of it is cut').toBe(true)
    const atRest = await boxOf(titleBox, 'the title at rest')
    await expect(row.locator('[data-wait-actions]')).toHaveCSS('opacity', '0')

    await row.hover()
    await expect(row.locator('[data-wait-actions]')).toHaveCSS('opacity', '1')
    const hovered = await boxOf(titleBox, 'the title on hover')
    for (const side of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(hovered[side] - atRest[side]), `the title's ${side} on hover`).toBeLessThanOrEqual(0.5)
    expect(meets(hovered, await boxOf(row.locator('[data-wait-actions]'), 'the icons')), 'the icons never cover the title').toBe(false)
    await row.getByRole('button', { name: 'Edit' }).hover()
    await expect(page.locator('[data-tooltip]')).toHaveText('Edit')
  } finally {
    expect((await page.request.delete(`/api/wait-tasks/${task.id}`)).ok(), 'the task was taken off again').toBe(true)
  }

  // --- Settings → tags, at the app's minimum width (D-368).
  await page.setViewportSize({ width: 640, height: 900 })
  await openSettings(page, 'journal')
  const add = page.locator('[data-settings="tags"] [data-tag-add]')
  await expect(add.locator('[data-tag-emoji]')).toBeVisible()
  // The three read in one frame: Settings is still drawing the sections above, and three reads could straddle a shift.
  const tops = await add.evaluate((form) => ['[data-tag-name]', '[data-tag-colour]', '[data-tag-emoji]'].map((selector) => form.querySelector(selector)?.getBoundingClientRect().top ?? Number.NaN))
  for (const top of tops) expect(Math.abs(top - (tops[0] ?? NaN)), `the tag fields share one line: ${tops.join(', ')}`).toBeLessThanOrEqual(1)

  // «حداکثر 20 نویسه» is an (i) beside its label: shut at rest, open on focus, shut by Esc, open on hover.
  const info = add.locator('[data-info-hint]')
  const tip = page.locator('[data-tooltip]')
  await expect(tip).toHaveCount(0)
  // Reached by the keyboard: the next stop after the name's box — after it in the tree so a form's first focus is its box
  // (D-814), beside its label on the screen. Settled first — a tooltip closes on
  // any scroll (Radix), and Settings is still drawing sections above while it loads.
  await info.scrollIntoViewIfNeeded()
  let last = Number.NaN
  await expect.poll(async () => {
    const y = (await boxOf(info, 'the (i)')).y
    const still = y === last
    last = y
    return still
  }, { message: 'Settings has stopped moving', intervals: [150] }).toBe(true)
  await add.locator('[data-tag-name]').focus()
  await page.keyboard.press('Tab')
  await expect(info).toBeFocused()
  await expect(tip).toHaveText('Up to 20 characters.')
  await page.keyboard.press('Escape')
  await expect(tip).toHaveCount(0)
  await add.locator('[data-tag-name]').focus()
  await info.hover()
  await expect(tip).toHaveText('Up to 20 characters.')
  await expect(add.locator('[data-tag-name]'), 'the box is still described by its hint').toHaveAccessibleDescription('Up to 20 characters.')
})
