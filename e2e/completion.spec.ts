import { expect, test, type Page } from '@playwright/test'

import { accountByApi } from './account-api.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **«تکمیل داده‌ها», as he reaches it** (PLAYS-1B item 1, his brief and Q1; D-996). From «آمار», the never-tagged row of
 * the missed plans' table opens the screen for the page's account and range; it lists the trade that names no play — its
 * plan's text on the row, the plan itself never a row of its own — and the missed plan. One press settles the trade AND
 * its plan; «بدون پلی» settles the missed plan; nothing remains. The rules are the repository's and the route's, held by
 * their tests; this is the journey. (A closed trade cannot be made over the API — only the sync settles one — so the
 * missed plans' row is the way in here; the per-play table's is held by the render test.)
 *
 * Red-proof, against this file alone: the press sent without `with_plan` — the plan stays blank, then shows as its own row.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Journal navigation' })

test('«آمار» opens «تکمیل داده‌ها»; one press settles a trade and its plan, another the missed plan', async ({ page }, info) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Complete — ${info.project.name}`, NO_RULES)
  const position = { account_id: accountId, day: today, timeframe: 'M5', symbol: 'XAUUSD', entry_price_scaled: 416_000, stop_price_scaled: 415_500, target_price_scaled: 417_000 } as const
  const long = 'buy the pullback to the prior day’s high, then hold through the first test and add on the retest; '.repeat(2).trim()
  const plan = await postCard(page, { ...position, kind: 'PLAN', direction: 'LONG', occurred_at: `${today}T09:00:00+03:30`, body: long })
  const trade = await postCard(page, { ...position, kind: 'TRADE', direction: 'LONG', occurred_at: `${today}T09:30:00+03:30`, body: '', from_plan_card_id: plan.id })
  const missed = await postCard(page, {
    ...position, kind: 'PLAN', direction: 'SHORT', stop_price_scaled: 416_500, target_price_scaled: 415_000, occurred_at: `${today}T10:00:00+03:30`, body: 'fade the spike',
  })
  const marked = await page.request.post(`/api/cards/${missed.id}/missed`)
  expect(marked.ok(), await marked.text()).toBe(true)

  await page.goto(`/#/stats?account=${accountId}`)
  await page.locator('[data-missed-play=""] [data-complete-link]').click()
  await expect(page).toHaveURL(new RegExp(`#/complete\\?account=${accountId}&from=${today}&to=${today}$`))
  await expect(sidebar(page).getByRole('link', { name: 'Statistics', exact: true })).toHaveAttribute('aria-current', 'page')

  const remaining = page.locator('[data-completion-remaining]')
  await expect(remaining).toHaveText('With no play: 2 left')
  await expect(page.locator(`[data-completion-row="${plan.id}"]`), 'the plan rides its trade').toHaveCount(0)
  const tradeRow = page.locator(`[data-completion-row="${trade.id}"]`)
  await expect(tradeRow).toContainText('Trade') // the kind by its name, no «#» (UX-11 item 5)
  await expect(tradeRow).not.toContainText('#trade')
  // Geometry, both directions: the plan's text stays one line, clipped on its row — the page never scrolls sideways.
  const planText = tradeRow.locator('[data-completion-text]')
  await expect(planText).toHaveText(long)
  expect(await planText.evaluate((element) => element.scrollWidth > element.clientWidth), 'the long text is clipped').toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no sideways scroll').toBe(true)

  const chip = tradeRow.locator('[data-chip]:not([data-chip="NONE"])').first()
  const play = await chip.getAttribute('data-chip')
  await chip.click()
  await expect(tradeRow).toHaveCount(0)
  await expect(remaining).toHaveText('With no play: 1 left')
  const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { cards: { id: string; setup_id: string | null }[] }
  const setupOf = (id: string): string | null | undefined => day.cards.find((card) => card.id === id)?.setup_id
  expect([setupOf(trade.id), setupOf(plan.id)], 'one press, both cards').toEqual([play, play])

  await page.locator(`[data-completion-row="${missed.id}"] [data-chip="NONE"]`).click()
  await expect(page.locator('[data-completion-empty]')).toHaveText('Every trade and plan in this range has a play.')
  await expect(remaining).toHaveText('With no play: 0 left')
})
