import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import type { PositionAnswer } from '../shared/live-position.ts'
import type { SizingStatus } from '../shared/live-guard/sizing-status.ts'
import type { GuardStatus } from '../shared/live-guard/status.ts'
import type { QuoteAnswer } from '../shared/quote.ts'
import type { Card } from '../shared/schemas/card.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { openSettings, saveSettings, unfoldAll } from './helpers.ts'
import { goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **«قیمت لحظه‌ای» on an open #trade card** (FIELD-1B, D-578 … D-581) — the quote, the three live figures and the next
 * add, polled only while he has pressed it, and stopped by everything that takes the card off his screen.
 *
 * **What is stubbed and what is real**, `trade-level-moves.spec.ts`'s arrangement: the card is a real row; what only
 * MetaTrader writes — its position ticket and its opening commission — is given to the day read in the browser, and the
 * quote, the position and the guard's status are answered there too (the run has no connector, D-241). The figures are
 * `live-trade.test.ts`'s and `nextAdd.test.ts`'s; the switch and freshness are `livePoll.test.ts`'s. This is the screen,
 * the timer's life, and that nothing but a GET is sent while it runs.
 *
 * Gold, long 1.00 lot from 4150.00 with its stop when set at 4140.00 (1R = 10.00), 7.00 a side. MetaTrader holds it
 * with its stop moved to the entry; the Bid is 4155.00 and the Ask 4155.30.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const TICKET = 'POSITION:14178684'
const QUOTE: QuoteAnswer = { state: 'present', symbol: 'XAUUSD', price_scale: 100, bid_scaled: 415_500, ask_scaled: 415_530, age_seconds: 1, read_at: '2026-10-18T12:00:00+03:30' }
const OPEN: PositionAnswer = {
  state: 'open', symbol: 'XAUUSD', direction: 'LONG', price_scale: 100, entry_scaled: 415_000, stop_scaled: 415_000, target_scaled: 418_000, volume_lots_hundredths: 100, swap_minor: 0,
}
const FIRST_LEG = { allowed_risk_minor: 100_000, room_before_minor: 200_000 }
const SIZING: SizingStatus = {
  per_trade_minor: 100_000, rr_min_hundredths: 200, max_adds: 2, lock_stops: null,
  pyramids: [{ symbol: 'XAUUSD', direction: 'LONG', legs: 1, at_risk: 0, at_risk_legs: [], earlier: [FIRST_LEG] }],
  commissions: { XAUUSD: { paid_minor: 700, volume_lots_hundredths: 100 } },
}
const watching = (accountId: string, day: string, sizing: SizingStatus = SIZING): GuardStatus => ({
  state: 'watching', account_id: accountId, login: 53_196_379, at: `${day}T12:30:00+03:30`, broker_day: day,  trades: null,
  unavailable: [], unpriced: [], scale_differs: [], no_recorder: [], sizing, prop: null, day_pnl_minor: 0, balance_at_day_start_minor: 10_000_000,
  budget: { budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: 0, used_minor: 0 }, lock: { state: 'waiting', trigger_minor: 200_000, level_minor: 100_000, secured: { state: 'known', secured_minor: 0 } } },
  reader: 'never', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
})

interface Terminal {
  /**
   * Every read of the position — the one route only these lines ask. (The quote route is not counted: a #plan's order
   * strip reads it on its own beat, D-544.)
   */
  readonly reads: string[]
  /** Every request that was not a GET. */
  readonly sent: string[]
  answering: boolean
  position: PositionAnswer
}

/** A real open trade, the terminal answered in the browser, and today's page open on it — folded, as every day opens. */
async function liveDay(page: Page, name: string, guard: 'watching' | 'off' = 'watching'): Promise<{ terminal: Terminal; card: Locator; accountId: string; today: string }> {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, name, NO_RULES)
  const trade = await postCard(page, {
    ...goldPlan(accountId, today, 414_000, 100), kind: 'TRADE', entry_price_scaled: 415_000, target_price_scaled: 418_000, body: 'Live long',
  })
  await postCard(page, { ...goldPlan(accountId, today, 414_000, 100), body: 'A plan, never live' })
  const terminal: Terminal = { reads: [], sent: [], answering: true, position: OPEN }
  page.on('request', (request) => { if (request.method() !== 'GET') terminal.sent.push(`${request.method()} ${request.url()}`) })

  await page.route(new RegExp(`/api/accounts/${accountId}/days/${today}$`), async (route: Route) => {
    const response = await route.fetch()
    const day = (await response.json()) as { cards: Card[] }
    const cards = day.cards.map((card): Card => (card.id === trade.id ? { ...card, mt5_position_ticket: TICKET, commission_minor: -700 } : card))
    await route.fulfill({ response, json: { ...day, cards } })
  })
  await page.route('**/api/terminal/quote/**', async (route) => {
    if (!terminal.answering) return route.abort('connectionrefused')
    return route.fulfill({ json: QUOTE })
  })
  await page.route('**/api/terminal/position/**', async (route) => {
    terminal.reads.push(route.request().url())
    if (!terminal.answering) return route.abort('connectionrefused')
    return route.fulfill({ json: terminal.position })
  })
  await page.route('**/api/live/accounts/*/alerts*', (route: Route) => route.fulfill({
    json: { alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard: guard === 'off' ? { state: 'off' } : watching(accountId, today) },
  }))
  await page.clock.install()
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  return { terminal, card: page.locator('ol > li').filter({ hasText: 'Live long' }), accountId, today }
}

const toggle = (card: Locator): Locator => card.locator('[data-live-toggle]')
/** No read is asked for over the next three intervals: the timer is gone. */
async function staysQuiet(page: Page, terminal: Terminal): Promise<void> {
  const asked = terminal.reads.length
  await page.clock.fastForward(95_000)
  expect(terminal.reads.length).toBe(asked)
}

test('off until pressed; pressed, the quote, the three live figures and the next add — and nothing but a GET is sent', async ({ page }) => {
  const { terminal, card } = await liveDay(page, 'Live figures')

  await expect(page.locator('ol > li').filter({ hasText: 'A plan, never live' }).locator('[data-live-toggle]')).toHaveCount(0)
  await expect(toggle(card)).toHaveText('Live price')
  await expect(card.locator('[data-live-quote]')).toHaveCount(0)
  await page.clock.fastForward(60_000)
  expect(terminal.reads, 'nothing is read before the press').toEqual([])

  await toggle(card).click()
  await expect(toggle(card)).toHaveText('Stop')
  await expect(card.locator('[data-live-quote]')).toHaveText(/^Bid 4155\.00 · Ask 4155\.30 \(\d+ s ago\)$/)
  await expect(card.locator('[data-live-figure="pnl"]')).toContainText('486.00')
  await expect(card.locator('[data-live-figure="pnl"]')).toContainText('+0.50R')
  await expect(card.locator('[data-live-figure="break-even"]')).toHaveText('+4.86 (break-even 4150.14)')
  // The stop is at the entry: it guarantees the two commissions lost, −14.00, and 0R.
  await expect(card.locator('[data-live-figure="locked"]')).toContainText('14.00')
  await expect(card.locator('[data-live-figure="locked"]')).toContainText('0.00R')

  // The next add: leg 2 may risk 500.00; at this leg's own 10.00 stop, 0.49 lot — then 0.61 at 8.00.
  const next = card.locator('[data-next-add]')
  await expect(next.locator('[data-next-add-input="distance"]')).toHaveValue('10.00')
  await expect(next.locator('[data-next-add-fact="allowed"]')).toContainText('500.00 USD')
  await expect(next.locator('[data-next-add-fact="lots"]')).toContainText('0.49')
  await next.locator('[data-next-add-input="distance"]').fill('8.00')
  await expect(next.locator('[data-next-add-fact="lots"]')).toContainText('0.61')
  await expect(next.locator('[data-next-add-b6="all"]')).toHaveText('Every earlier leg is at break-even.')

  // One poller, on the interval: a read at the press, one more each 30 s.
  const atPress = terminal.reads.length
  await page.clock.fastForward(30_000)
  await expect.poll(() => terminal.reads.length).toBe(atPress + 1)
  expect(terminal.sent).toEqual([])
})

test('stops on «Stop», and a shown tab does not start it again', async ({ page }) => {
  const { terminal, card } = await liveDay(page, 'Live stop')
  await toggle(card).click()
  await expect(card.locator('[data-live-quote]')).toBeVisible()
  await toggle(card).click()
  await expect(card.locator('[data-live-quote]')).toHaveCount(0)
  await staysQuiet(page, terminal)
})

test('stops when the card is folded', async ({ page }) => {
  const { terminal, card } = await liveDay(page, 'Live fold')
  await toggle(card).click()
  await expect(card.locator('[data-live-quote]')).toBeVisible()
  await card.getByRole('button', { name: 'Fold card' }).click()
  // Folding is animated (14c): the body leaves the page when it ends, and its timer with it. Fast-forwarding before
  // then would fire a tick of a card still mid-fold (seen in the sharded run), so wait for it to be gone.
  await expect(card.locator('[data-live-trade]')).toHaveCount(0)
  await staysQuiet(page, terminal)
})

test('stops when he goes to another day', async ({ page }) => {
  const { terminal, card } = await liveDay(page, 'Live away')
  await toggle(card).click()
  await expect(card.locator('[data-live-quote]')).toBeVisible()
  const back = (await page.evaluate(() => document.documentElement.dir)) === 'rtl' ? 'ArrowRight' : 'ArrowLeft'
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur() })
  await page.keyboard.press(back)
  await expect(page.locator('ol > li').filter({ hasText: 'Live long' })).toHaveCount(0)
  await staysQuiet(page, terminal)
})

test('stops when the tab is hidden, and stays stopped when it is shown again', async ({ page }) => {
  const { terminal, card } = await liveDay(page, 'Live hidden')
  await toggle(card).click()
  await expect(card.locator('[data-live-quote]')).toBeVisible()
  const show = (state: 'hidden' | 'visible') => page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, state)
  await show('hidden')
  await expect(toggle(card)).toHaveText('Live price')
  await show('visible')
  await staysQuiet(page, terminal)
})

test('stops for good when MetaTrader no longer holds the position', async ({ page }) => {
  const { terminal, card } = await liveDay(page, 'Live closed')
  await toggle(card).click()
  await expect(card.locator('[data-live-quote]')).toBeVisible()
  terminal.position = { state: 'closed' }
  await page.clock.fastForward(30_000)
  await expect(card.locator('[data-live-closed]')).toHaveText('This position is closed in MetaTrader.')
  await expect(toggle(card)).toHaveCount(0)
  await staysQuiet(page, terminal)
})

test('past two intervals with no fresh quote, the lines dim, say «old», and keep their figures', async ({ page }) => {
  const { terminal, card } = await liveDay(page, 'Live stale')
  await toggle(card).click()
  await expect(card.locator('[data-live-figure="pnl"]')).toContainText('486.00')
  terminal.answering = false
  await page.clock.fastForward(30_000)
  await expect(card.locator('[data-live-problem="unreachable"]')).toHaveText('MetaTrader cannot be reached.')
  await expect(card.locator('[data-live-quote]'), 'one interval: still fresh').not.toHaveAttribute('data-live-stale')
  await page.clock.fastForward(31_000)
  await expect(card.locator('[data-live-quote]')).toHaveAttribute('data-live-stale', '')
  await expect(card.locator('[data-live-quote]')).toContainText('old')
  await expect(card.locator('[data-live-quote]')).toContainText('4155.00')
  await expect(card.locator('[data-live-figure="pnl"]')).toContainText('486.00')
})

test('says MetaTrader cannot be reached when it never answers, and shows no figure', async ({ page }) => {
  const { terminal, card } = await liveDay(page, 'Live unreachable')
  terminal.answering = false
  await toggle(card).click()
  await expect(card.locator('[data-live-problem="unreachable"]')).toHaveText('MetaTrader cannot be reached.')
  await expect(card.locator('[data-live-quote]')).toHaveCount(0)
  await expect(card.locator('[data-live-figures]')).toHaveCount(0)
})

test('reads at the interval chosen in Settings, and never faster than 30 s', async ({ page }) => {
  const { terminal, card, accountId, today } = await liveDay(page, 'Live interval')
  await openSettings(page, 'journal')
  const choice = page.locator('[data-live-quote-interval="120000"]')
  await expect(page.locator('[data-live-quote-interval="30000"]')).toBeChecked()
  await choice.check()
  // UX-6B (D-819): kept by «ژورنال»'s one «ذخیره», like every box of the pane.
  await saveSettings(page, 'journal')
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  await toggle(card).click()
  await expect(card.locator('[data-live-quote]')).toBeVisible()
  const atPress = terminal.reads.length
  await page.clock.fastForward(60_000)
  expect(terminal.reads.length).toBe(atPress)
  await page.clock.fastForward(61_000)
  await expect.poll(() => terminal.reads.length).toBe(atPress + 1)

  // A value under the floor, however it got there, reads as 30 s.
  await page.evaluate(() => { window.localStorage.setItem('hamrah.quoteInterval', '5000') })
  await toggle(card).click()
  await toggle(card).click()
  const again = terminal.reads.length
  await page.clock.fastForward(10_000)
  expect(terminal.reads.length).toBe(again)
})

/**
 * The plan form's own gate preview (PLAN-2, D-765): 300 ms after it opens it asks the executor's gates with a body —
 * `POST /api/executor/plan-gates`, a read that writes nothing (`executor-routes.ts`). Whether it had left before the
 * check below depended on the machine's speed — the 2026-11-21 23:03 gate saw exactly it, and only it (FLAKY-5, D-1063).
 * So the check is blind to that one method and path, and to nothing else: a card's POST, PATCH or DELETE, a send, a
 * cancel, a replace, an image, a link or a tag still fail it.
 */
const GATE_PREVIEW = `POST ${WEB_ORIGIN}/api/executor/plan-gates`

test('«Plan» opens a #plan with the next add’s figures, and nothing is saved by it', async ({ page }) => {
  const { terminal, card } = await liveDay(page, 'Live plan')
  await toggle(card).click()
  const next = card.locator('[data-next-add]')
  await next.locator('[data-next-add-input="distance"]').fill('8.00')
  await next.locator('[data-next-add-plan]').click()
  const form = page.getByRole('dialog')
  await expect(form.getByLabel('Entry', { exact: true })).toHaveValue('4155.30')
  await expect(form.getByLabel('Stop', { exact: true })).toHaveValue('4147.30')
  expect(terminal.sent.filter((sent) => sent !== GATE_PREVIEW)).toEqual([])
})

test.describe('in Farsi', () => {
  type StorageState = Exclude<Parameters<typeof test.use>[0]['storageState'], string | undefined>
  const FARSI: StorageState = { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] }
  test.use({ storageState: FARSI })

  test('the lines in his words, with Latin figures — and the next add only today with the guard on', async ({ page }) => {
    const { card } = await liveDay(page, 'Live Farsi', 'off')
    await expect(toggle(card)).toHaveText('قیمت لحظه‌ای')
    await toggle(card).click()
    await expect(toggle(card)).toHaveText('توقف')
    await expect(card.locator('[data-live-quote]')).toContainText('پیش')
    await expect(card.locator('[data-live-figures] dt')).toHaveText(['سود/زیان لحظه‌ای', 'فاصله تا سربه‌سر', 'قفل‌شده با حد ضرر فعلی'])
    await expect(card.locator('[data-next-add="today-only"]')).toContainText('فقط امروز و با نگهبان روشن.')
    expect(/[۰-۹٠-٩]/.test((await card.locator('[data-live-trade]').allInnerTexts()).join(' '))).toBe(false)
  })
})
