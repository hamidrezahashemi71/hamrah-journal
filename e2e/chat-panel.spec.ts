import { expect, test, type Page, type Route } from '@playwright/test'

import { accountByApi, openDayOf } from './account-api.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **«گفت‌وگو» as a floating button and a panel** (UX-7 item 5, D-850) — the geometry in both directions and the
 * journey, with Claude's answer stubbed at the routes (no key, no model, nothing spent). The gates, the contract and the
 * budget are the server's and untouched; what this holds is where the button sits and what the panel does.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

interface Stub { open: boolean; thread: unknown[] }

function message(id: number, role: 'USER' | 'AI', body: string, day: string): Record<string, unknown> {
  const answer = role === 'AI'
  return {
    id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`, thread_id: '00000000-0000-4000-8000-0000000000f1', seq: id, role, body,
    image_count: 0, gate: 'ANY', model: answer ? 'claude-sonnet-5-5' : null, input_tokens: answer ? 1_000 : 0, output_tokens: answer ? 200 : 0,
    outcome: answer ? 'ANSWERED' : null, saved_card_id: null, created_at: `${day}T10:00:00+03:30`,
  }
}

async function stubClaude(page: Page, day: string, stub: Stub): Promise<void> {
  await page.route('**/api/ai/accounts/*/today', (route: Route) => route.fulfill({
    json: {
      day, verdict: stub.open ? { open: true, gate: 'ANY', planCardId: null } : { open: false, reason: 'POSITION' },
      meter: { used: 1_200, budget: 200_000 }, key: { set: true, last4: 'abcd', expires_on: '2027-01-01', days_left: 60 },
      thread: stub.thread, morning: null, dayEnded: false, evening: null,
    },
  }))
  await page.route('**/api/ai/accounts/*/messages', (route: Route) => {
    const question = message(1, 'USER', 'بازار امروز؟', day)
    const answer = message(2, 'AI', 'بازار رنج است.', day)
    stub.thread = [question, answer]
    const events = [{ type: 'delta', text: 'بازار رنج' }, { type: 'delta', text: ' است.' }, { type: 'done', message: answer, meter: { used: 2_400, budget: 200_000 }, failure: null }]
    return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('') })
  })
}

const rectOf = async (page: Page, selector: string) => {
  const box = await page.locator(selector).first().boundingBox()
  if (box === null) throw new Error(`${selector} is not on screen`)
  return box
}

test('the button sits in the bottom-start corner beside the sidebar’s, over no card’s actions, at 1280 and 390', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Chat geometry (${testInfo.project.name})`, NO_RULES)
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'the range holds' })
  await stubClaude(page, today, { open: true, thread: [] })
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 })
    await openDayOf(page, accountId, today)
    const rtl = await page.evaluate(() => document.documentElement.dir === 'rtl')
    const launcher = await rectOf(page, '[data-ai-launcher]')
    const toggle = await rectOf(page, '[data-sidebar-toggle]')
    // The same foot, beside it towards the inline end, not on it.
    expect(Math.abs(launcher.y + launcher.height - (toggle.y + toggle.height)), `${String(width)} px: one foot`).toBeLessThanOrEqual(4)
    if (rtl) expect(launcher.x + launcher.width, `${String(width)} px: beside it`).toBeLessThanOrEqual(toggle.x)
    else expect(launcher.x, `${String(width)} px: beside it`).toBeGreaterThanOrEqual(toggle.x + toggle.width)
    // Never over a card's actions.
    for (const actions of await page.locator('[data-card-actions]').all()) {
      const slot = await actions.boundingBox()
      if (slot === null) continue
      const apart = launcher.x + launcher.width <= slot.x || slot.x + slot.width <= launcher.x || launcher.y + launcher.height <= slot.y || slot.y + slot.height <= launcher.y
      expect(apart, `${String(width)} px: clear of a card's actions`).toBe(true)
    }
  }
})

/*
 * The journey, one test until FLAKY-3 (D-1010): it ran at 18 of its 30 s in a green gate and 33 in a slow one, so it was
 * split at its "and"s — the answer, the closing and its memory, the gate. Each part opens its own day.
 */
async function chatDay(page: Page, name: string, stub: Stub): Promise<void> {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, name, NO_RULES)
  await stubClaude(page, today, stub)
  await openDayOf(page, accountId, today)
}

test('press → the panel; an answer streams in', async ({ page }, testInfo) => {
  await chatDay(page, `Chat answer (${testInfo.project.name})`, { open: true, thread: [] })

  await page.locator('[data-ai-launcher]').click()
  const panel = page.getByRole('dialog', { name: 'Conversation' })
  await expect(panel).toBeVisible()
  await expect(panel.locator('[data-ai-meter]')).toHaveText('1,200 / 200,000')
  await expect(panel.locator('[data-ai-morning-button]')).toBeVisible()
  await expect(panel.locator('[data-ai-evening-button]')).toBeVisible()

  // Ctrl+Enter sends; the answer arrives in the thread.
  await panel.locator('[data-ai-question]').fill('بازار امروز؟')
  await panel.locator('[data-ai-question]').press('Control+Enter')
  await expect(panel.locator('[data-ai-answer="ANSWERED"]')).toContainText('بازار رنج است.')
})

test('Esc closes; open or closed is remembered', async ({ page }, testInfo) => {
  await chatDay(page, `Chat memory (${testInfo.project.name})`, { open: true, thread: [] })
  const panel = page.getByRole('dialog', { name: 'Conversation' })
  await page.locator('[data-ai-launcher]').click()
  await expect(panel).toBeVisible()

  // Esc closes, and asks nothing: the question box is a draft of its own.
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.locator('[data-ai-launcher]').click()
  await expect(panel).toBeVisible()
  await page.reload()
  await expect(panel).toBeVisible()

  await panel.locator('[data-dialog-close]').click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('[data-ai-launcher]')).toBeVisible()
  await expect(page.locator('dialog')).toHaveCount(0)
})

test('a closed gate is a line, not a greyed box', async ({ page }, testInfo) => {
  await chatDay(page, `Chat gate (${testInfo.project.name})`, { open: false, thread: [] })
  const panel = page.getByRole('dialog', { name: 'Conversation' })
  await page.locator('[data-ai-launcher]').click()

  // A position open: the gate is one calm line above the composer; the box stays his to write in, and only sending waits.
  await expect(panel.locator('[data-ai-gate="POSITION"]')).toBeVisible()
  await expect(panel.locator('[data-ai-question]')).toBeEditable()
  await panel.locator('[data-ai-question]').fill('و حالا؟')
  await expect(panel.locator('[data-ai-send]')).toBeDisabled()
})
