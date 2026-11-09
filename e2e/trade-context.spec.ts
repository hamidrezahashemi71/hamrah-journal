import { expect, test } from '@playwright/test'

import { accountByApi, openDayOf } from './account-api.ts'
import { unfoldAll } from './helpers.ts'
import { goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **Holden's five questions under an open #trade — the keyboard journey** (SMB7-B, D-936; S3 "the full keyboard path in
 * a spec"). The cross-process part a unit cannot hold: the day's 1 / 2 / 3 open new cards from a window listener, and
 * inside the questions they must be answers instead; and the five reach the journal exactly once, and stay there.
 * The rules themselves are `flow.test.ts`'s; this is the screen and the server together.
 *
 * The trade is a real row with a MetaTrader ticket and nothing settling it — open by `isOpenTrade`, #live's own rule.
 *
 * Red-proof, against this file alone: `ownsKeys` taken out of `useCardKeymap` with the flow's `stopPropagation` (the two
 * layers) — the digit opened a card's form, the flow went under its dialog, and the journey failed.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

test('answers the five with the keys, once: 1 / 2 / 3 never open a card there, Esc keeps the draft, the fifth saves', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Context journey', NO_RULES)
  await postCard(page, { ...goldPlan(accountId, today, 438_941, 200), kind: 'TRADE', entry_price_scaled: 439_412, mt5_ticket: 'DEAL:9100001', body: 'Long at the level' })
  const sent: string[] = []
  page.on('request', (request) => { if (request.method() !== 'GET') sent.push(`${request.method()} ${new URL(request.url()).pathname}`) })
  await openDayOf(page, accountId, today)

  const offer = page.locator('[data-trade-context="offer"]')
  const slide = page.locator('[data-trade-context="asking"]')
  await expect(offer).toBeVisible()
  await offer.locator('[data-trade-context-start]').focus()
  await page.keyboard.press('Enter')
  await expect(slide).toHaveAttribute('data-trade-context-question', 'fresh_move')
  await expect(slide).toBeFocused()

  await page.keyboard.press('1')
  await page.keyboard.press('2')
  await expect(slide).toHaveAttribute('data-trade-context-question', 'institutions')
  // Back by the page's direction — ← left to right, → in the RTL project — the answer he gave pressed, and the keys
  // line naming that arrow; forward again. The day does not move: the arrows are the questions' here.
  const rtl = await page.evaluate(() => document.documentElement.dir === 'rtl')
  const [back, forward] = rtl ? ['ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight']
  await expect(slide).toContainText(`${rtl ? '→' : '←'} back`)
  await page.keyboard.press(back)
  await expect(slide).toHaveAttribute('data-trade-context-question', 'volume')
  await expect(slide.locator('[data-trade-context-answer="NO"]')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press(forward)
  await expect(slide).toHaveAttribute('data-trade-context-question', 'institutions')
  await expect(page).toHaveURL(new RegExp(`day=${today}`))

  // Esc folds it back to the row, his two answers kept: «Continue», at the third question.
  await page.keyboard.press('Escape')
  await expect(offer.locator('[data-trade-context-start]')).toHaveText('Continue')
  await expect(offer.locator('[data-trade-context-start]')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(slide).toHaveAttribute('data-trade-context-question', 'institutions')
  await page.keyboard.press('3')
  await page.keyboard.press('1')
  await page.keyboard.press('2')

  // Saved: the questions go, and the card — opened, since a day opens folded — says the five in one line.
  await expect(offer).toHaveCount(0)
  await expect(slide).toHaveCount(0)
  const line = page.locator('[data-trade-context-line]')
  await unfoldAll(page)
  await expect(line).toHaveText('Context: fresh move yes · volume no · institutions don’t know · catalyst yes · strength no')
  // Not one digit opened a card form: no dialog was ever drawn by them.
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  expect(sent.filter((request) => request.includes('/context'))).toHaveLength(1)
  expect(sent).toEqual([expect.stringMatching(/^POST \/api\/cards\/[0-9a-f-]{36}\/context$/)])

  // Frozen and asked once: after a reload the line is the journal's, and nothing offers the questions again.
  await page.reload()
  await unfoldAll(page)
  await expect(line).toHaveText('Context: fresh move yes · volume no · institutions don’t know · catalyst yes · strength no')
  await expect(offer).toHaveCount(0)
})
