import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

import { SIDEBAR_STORAGE_KEY } from '../client/app/sidebar/sidebarShown.ts'
import { CARD_FILTER_STORAGE_KEY } from '../client/features/card-filter/storage.ts'
import { FEED_STORAGE_KEY } from '../client/features/position-feed/feedOpen.ts'
import type { TimelineMove } from '../shared/level-moves/timeline.ts'
import type { GuardStatus } from '../shared/live-guard/status.ts'
import type { Card } from '../shared/schemas/card.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { tokenColour } from './helpers.ts'
import { goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **Today's position events beside the day** (FIELD-1G, D-624…D-626).
 *
 * **What is stubbed and what is real** — `trade-level-moves.spec.ts`'s arrangement: the cards are real rows; what only
 * MetaTrader writes (the position ticket, a close's settlement and exit, the moves the guard keeps) is given to the
 * real day read in the browser. That each line is merged and ordered right is `feed.test.ts`'s; this is the screen.
 *
 * The suite's gold long, 2.00 lots from 4394.12, stop when set 4389.41 (1R 4.71). His clock is 30 minutes ahead of the
 * broker's: filled 12:05 broker (12:35 his); half closed at 12:20 (12:50); the stop to 4391.00 at 12:31, past the
 * entry to 4396.00 at 13:05, back down to 4390.00 at 13:20; the target out to 4405.00 at 12:40.
 *
 * At the default 1280 px the box is not drawn (1320 px with the rail), so every other spec runs as it did.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const TICKET = 'POSITION:14178684'
const WIDE = { width: 1400, height: 900 }
const feed = (page: Page): Locator => page.locator('[data-position-feed]')
const lines = (page: Page): Locator => feed(page).locator('[data-feed-line]')

async function feedDay(page: Page, name: string): Promise<{ accountId: string; today: string; yesterday: string; tradeId: string; closeId: string; dayReads: () => number }> {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, name, NO_RULES)
  const trade = await postCard(page, {
    ...goldPlan(accountId, today, 438_941, 200), kind: 'TRADE', entry_price_scaled: 439_412, target_price_scaled: 440_354, body: 'Feed long', mt5_broker_time: `${today}T12:05:00`,
  })
  const part = await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, body: 'Half off', profit_minor: 500, loss_minor: 0, mt5_broker_time: `${today}T12:20:00` })
  const move = (time: string, level: TimelineMove['level'], to: number): TimelineMove => ({ level, broker_time: `${today}T${time}`, price_scale: 100, to_scaled: to })
  const moves = [move('12:31:00', 'SL', 439_100), move('12:40:00', 'TP', 440_500), move('13:05:00', 'SL', 439_600), move('13:20:00', 'SL', 439_000)]

  let reads = 0
  await page.route(new RegExp(`/api/accounts/${accountId}/days/${today}$`), async (route: Route) => {
    reads += 1
    const response = await route.fetch()
    const day = (await response.json()) as { cards: Card[] }
    const cards = day.cards.map((card): Card => {
      if (card.id === trade.id) return { ...card, occurred_at: `${today}T12:35:00+03:30`, mt5_ticket: 'DEAL:800000001', mt5_position_ticket: TICKET }
      if (card.id === part.id) {
        return { ...card, occurred_at: `${today}T12:50:00+03:30`, mt5_ticket: 'DEAL:800000002', settles_card_id: trade.id, exit_price_scaled: 440_000, exit_price_scale: 100, exit_reason: 'OTHER', closed_volume_lots_hundredths: 100 }
      }
      return card
    })
    await route.fulfill({ response, json: { ...day, cards, level_moves: { [TICKET]: moves } } })
  })
  return { accountId, today, yesterday, tradeId: trade.id, closeId: part.id, dayReads: () => reads }
}

const watching = (accountId: string, day: string, moves_at: string | null): GuardStatus => ({
  state: 'watching', account_id: accountId, login: 53_196_379, at: `${day}T12:30:00+03:30`, broker_day: day,  trades: null,
  unavailable: [], unpriced: [], scale_differs: [], no_recorder: [], budget: null, sizing: null, prop: null, day_pnl_minor: 0, balance_at_day_start_minor: 10_000_000,
  reader: 'never', recorded_at: null, moves_at, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
})

test('lists today’s events newest first, each at his time with its #NN, in the #trade history’s own tones', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { accountId, today } = await feedDay(page, 'Feed lines')
  await openDayOf(page, accountId, today)

  await expect(lines(page).locator('[data-feed-time]')).toHaveText(['13:50', '13:35', '13:10', '13:01', '12:50', '12:35'])
  await expect(lines(page).locator('[data-feed-number]')).toHaveText(Array(6).fill('#01'))
  await expect(lines(page).locator('[data-feed-value]')).toHaveText([
    'SL 4390.00 widened −1.27R', 'SL 4396.00 locked +0.40R', 'TP 4405.00 widened +0.31R', 'SL 4391.00 reduced −0.66R', /^Close 1\.00 of 2\.00 4400\.00 \+5\.00/, 'Buy 2.00 at 4394.12',
  ])
  await expect(lines(page).nth(1).locator('[data-feed-tag="locked"]')).toHaveCSS('color', await tokenColour(page, '--profit'))
  await expect(lines(page).nth(0).locator('[data-feed-tag="widened"]')).toHaveCSS('color', await tokenColour(page, '--loss'))
  await expect(lines(page).nth(3).locator('[data-feed-tag="reduced"]')).toHaveCSS('color', await tokenColour(page, '--text-secondary'))
  // The e2e run has no guard: the box says what the day knows, and that it will not update.
  await expect(feed(page).locator('[data-feed-note="guard-off"]')).toHaveText('Guard off — not updating')
})

test('a line goes to its card — unfolded, in view, flashed once — and through the day’s filter, which it clears', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { accountId, today, tradeId, closeId } = await feedDay(page, 'Feed clicks')
  // Only starred cards: the trade and its close are both hidden by the filter.
  await page.goto('/')
  await page.evaluate(([key, id]) => { window.localStorage.setItem(key, JSON.stringify({ [id]: { kinds: [], tags: [], untagged: false, starred: true } })) }, [CARD_FILTER_STORAGE_KEY, accountId] as const)
  await openDayOf(page, accountId, today)
  await expect(page.locator(`[data-card-id="${tradeId}"]`)).toHaveCount(0)

  await lines(page).last().locator('button').click()
  const card = page.locator(`[data-card-id="${tradeId}"]`)
  await expect(card).toBeInViewport()
  await expect(card.locator('[data-level-history="SL"]')).toBeVisible()
  await expect(card).toHaveAttribute('data-flash', '')
  await expect(card).not.toHaveAttribute('data-flash', '')

  await lines(page).filter({ has: page.locator('[data-feed-value]', { hasText: 'Close 1.00 of 2.00' }) }).locator('button').click()
  await expect(page.locator(`[data-card-id="${closeId}"]`)).toBeInViewport()
})

test('on another day it is absent — no heading, no «Today only», no empty box (UX-11 item 30)', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { accountId, yesterday } = await feedDay(page, 'Feed yesterday')
  await openDayOf(page, accountId, yesterday)
  // The column is drawn beside the day — its sessions box is there — and holds no box of the feed.
  await expect(page.locator('[data-side-column] [data-sessions-box]')).toBeVisible()
  await expect(feed(page)).toHaveCount(0)
  await expect(page.locator('[data-side-column]').getByText('Position events')).toHaveCount(0)
})

async function openAt(page: Page, accountId: string, today: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 })
  await openDayOf(page, accountId, today)
}

test('drawn only while the window leaves its room past the column’s end edge, on that side — with the rail', async ({ page }) => {
  const { accountId, today } = await feedDay(page, 'Feed widths')
  await openAt(page, accountId, today, 1330)
  await expect(feed(page)).toBeVisible()
  const rtl = await page.evaluate(() => document.documentElement.dir === 'rtl')
  const box = await feed(page).boundingBox()
  const column = await page.locator('[data-column]').boundingBox()
  if (box === null || column === null) throw new Error('both are drawn')
  // The inline-end side: right of the column left-to-right, left of it right-to-left; never over it.
  if (rtl) expect(box.x + box.width).toBeLessThanOrEqual(column.x)
  else expect(box.x).toBeGreaterThanOrEqual(column.x + column.width)

  await openAt(page, accountId, today, 1310)
  await expect(page.locator('[data-column]')).toBeVisible()
  await expect(feed(page)).toHaveCount(0)
})

test('drawn only while the window leaves its room past the column’s end edge — without the rail', async ({ page }) => {
  const { accountId, today } = await feedDay(page, 'Feed widths, no rail')
  // The rail put away: the column has 160 px more beside it, so 1170 px is room enough and 1150 px is not.
  await page.addInitScript((key) => { window.localStorage.setItem(key, 'hidden') }, SIDEBAR_STORAGE_KEY)
  await openAt(page, accountId, today, 1170)
  await expect(feed(page)).toBeVisible()
  await openAt(page, accountId, today, 1150)
  await expect(page.locator('[data-column]')).toBeVisible()
  await expect(feed(page)).toHaveCount(0)
})

test('folds to a rail with today’s count, remembered by this browser, and the header and column keep their widths', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { accountId, today } = await feedDay(page, 'Feed fold')
  await openDayOf(page, accountId, today)
  const widths = async () => page.evaluate(() => [document.querySelector('[data-column]'), document.querySelector('[data-sticky-bar]')].map((one) => one?.getBoundingClientRect().width))
  await expect(lines(page)).toHaveCount(6)
  const open = await widths()

  await feed(page).getByRole('button', { name: 'Fold the position events' }).click()
  await expect(feed(page)).toHaveAttribute('data-position-feed', 'folded')
  await expect(feed(page).locator('[data-feed-count]')).toHaveText('6')
  expect(await widths()).toEqual(open)
  expect(await page.evaluate((key) => window.localStorage.getItem(key), FEED_STORAGE_KEY)).toBe('folded')

  await page.reload()
  await expect(feed(page)).toHaveAttribute('data-position-feed', 'folded')
  await feed(page).getByRole('button', { name: /^Position events — 6 today/ }).click()
  await expect(lines(page)).toHaveCount(6)

  // And the same as a window with no room for it at all.
  await page.setViewportSize({ width: 1310, height: 900 })
  await expect(feed(page)).toHaveCount(0)
  expect(await widths()).toEqual(open)
})

test('asks for nothing of its own: the same requests with the box as without, and none from using it', async ({ page }) => {
  const { accountId, today } = await feedDay(page, 'Feed requests')
  const seen: string[] = []
  page.on('request', (request) => { if (new URL(request.url()).pathname.startsWith('/api/')) seen.push(`${request.method()} ${new URL(request.url()).pathname}`) })
  const loadAt = async (width: number): Promise<string[]> => {
    await page.setViewportSize({ width, height: 900 })
    seen.length = 0
    await openDayOf(page, accountId, today)
    await expect(page.locator(`[data-card-id]`).first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    // Which routes, not how often: `openDayOf` loads twice (a goto, then a reload), and how many of each a double load
    // races in is the page's timing, not the box's. A route of the box's own would be a new entry here.
    return [...new Set(seen)].sort()
  }
  const without = await loadAt(1280)
  const withBox = await loadAt(1400)
  await expect(lines(page)).toHaveCount(6)
  // The feed adds none of its own — and since «گفت‌وگو» left the column for its floating button (UX-7 item 5, D-850),
  // nothing reads Claude's day until he opens its panel, at any width.
  expect(withBox).toEqual(without)

  seen.length = 0
  await feed(page).getByRole('button', { name: 'Fold the position events' }).click()
  await feed(page).getByRole('button', { name: /^Position events/ }).click()
  await lines(page).first().locator('button').click()
  await page.waitForTimeout(300)
  expect(seen).toEqual([])
})

/*
 * The guard's 5-s read, with the day re-read only when the guard has written. One journey until FLAKY-3 (D-1010), split
 * at its "and": it ran at 28.5 of its 30 s in a green gate. Each half opens the day itself; the move waits for the
 * page's first read of the guard, so it is a change the page sees, as the standing status before it was.
 */
async function guardedDay(page: Page, name: string) {
  await page.setViewportSize(WIDE)
  const { accountId, today, dayReads } = await feedDay(page, name)
  const said = { guard: watching(accountId, today, null) }
  await page.route('**/api/live/accounts/*/alerts*', (route: Route) => route.fulfill({ json: { alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard: said.guard } }))
  const firstRead = page.waitForResponse((answer) => answer.url().includes('/api/live/accounts/') && answer.url().includes('/alerts'))
  await openDayOf(page, accountId, today)
  await firstRead
  await expect(lines(page)).toHaveCount(6)
  return { accountId, today, dayReads, said }
}

test('a status that stands re-reads nothing', async ({ page }) => {
  const { dayReads } = await guardedDay(page, 'Feed refresh')
  await expect(feed(page).locator('[data-feed-note="guard-off"]')).toHaveCount(0)
  const before = dayReads()

  // Two of the 5 s reads with nothing new: the day is not asked again.
  await page.waitForTimeout(11_000)
  expect(dayReads()).toBe(before)
})

test('a stop move the guard keeps re-reads the day once', async ({ page }) => {
  const { accountId, today, dayReads, said } = await guardedDay(page, 'Feed refresh move')
  const before = dayReads()

  said.guard = watching(accountId, today, `${today}T13:20:05+03:30`)
  await expect.poll(dayReads, { timeout: 12_000 }).toBe(before + 1)
  await page.waitForTimeout(6_000)
  expect(dayReads()).toBe(before + 1)
})
