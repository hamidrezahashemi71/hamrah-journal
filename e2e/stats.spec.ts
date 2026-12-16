import { expect, test, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { VEIL_PIN_KEY } from '../client/features/day-rules/veil.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { HARNESS_PINS } from './harness-pins.ts'

import { accountByApi, openDayOf } from './account-api.ts'
import { goldPlan, loss, patchAccount, postCard, showBalanceDuringDay, todayAndYesterday } from './journal-api.ts'

/**
 * **«آمار» — the statistics page, as he reaches it** (STATS-1A, D-893): from the sidebar to the account's report, its
 * blocks in the page's one order (STATS-1C's among them), the equity chart drawn left to right in both directions (this
 * spec runs in the RTL project too, D-153), and «ذخیرهٔ CSV» answering in a test run — where no folder dialog ever opens
 * (D-899). The figures themselves are held by the domain and route tests; this is the journey and the geometry.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Journal navigation' })

async function seeded(page: Page, name: string): Promise<string> {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, name, NO_RULES)
  await patchAccount(page, accountId, { opened_on: yesterday })
  for (const day of [yesterday, today]) await postCard(page, { ...goldPlan(accountId, day, 439_000, 1), kind: 'TRADE' })
  await postCard(page, loss(accountId, yesterday, 2_000))
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 3_500, loss_minor: 0 })
  return accountId
}

test('the sidebar opens the account’s statistics, its blocks in the page’s order', async ({ page }, info) => {
  const accountId = await seeded(page, `Stats — journey ${info.project.name}`)
  await openDayOf(page, accountId, todayAndYesterday().today)
  await sidebar(page).getByRole('link', { name: 'Statistics', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`#/stats\\?account=${accountId}$`))
  await expect(sidebar(page).getByRole('link', { name: 'Statistics', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: 'Plan execution' })).toBeVisible()
  const order = await page.locator('[data-stats-section]').evaluateAll((sections) => sections.map((section) => section.getAttribute('data-stats-section')))
  expect(order).toEqual([
    'kpi', 'execution', 'outcomes', 'rolling', 'plays', // STATS-1C (D-986, D-987): the KPI row on top, by his B1
    'jeff-2x2', 'skill-scores', 'equity', 'daily', 'works', 'breakout-anticipation', 'move-capture', 'costs', 'mistakes', 'small', 'missed',
    'trades', 'mechanical-vs-me', 'speed', 'exports',
  ])
})

test('the equity chart runs left to right in either direction, and «ذخیرهٔ CSV» answers without a dialog', async ({ page }, info) => {
  const accountId = await seeded(page, `Stats — chart ${info.project.name}`)
  const { today, yesterday } = todayAndYesterday()
  await page.goto(`/#/stats?account=${accountId}`)
  // Scoped to the curve: STATS-1C's charts share its frame (D-987). They draw only from closed trades, which this journal
  // cannot hold (a result settles a trade by the sync alone); their LTR is held by the render and geometry tests.
  const chart = page.locator('[data-equity-chart] [data-chart-ltr]')
  await expect(chart).toBeVisible()
  expect(await chart.evaluate((element) => getComputedStyle(element).direction)).toBe('ltr')
  const first = await page.locator(`[data-equity-chart] [data-x-tick="${yesterday}"]`).boundingBox()
  const last = await page.locator(`[data-equity-chart] [data-x-tick="${today}"]`).boundingBox()
  expect(first?.x ?? Number.NaN).toBeLessThan(last?.x ?? Number.NaN)

  await page.getByRole('button', { name: 'Save CSV' }).click()
  await expect(page.locator('[data-stats-answer]')).toHaveText('No folder chosen — nothing was written.')
})

/**
 * **«آمار» reads the veil of the account it shows, and offers that account's eye** (the owner, 2026-12-04, decision 1;
 * D-1144): the app's day rules are the last day page's account, so after item 0 (D-1142) «آمار» of any other drew its money
 * hidden with nothing to lift it. Without the veil's pin (its subject); the mood picker's and the rest stay. The report is
 * the server's for a seeded PROP account (its balance off by default), with one closed trade of today added — a journal
 * cannot hold one without the sync — so the table has money the veil covers.
 */
test.describe('the balance’s veil on «آمار» — its own account’s', () => {
  test.use({
    storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }, ...HARNESS_PINS.filter((pin) => pin.name !== VEIL_PIN_KEY)] }] },
  })

  async function tradesOf(page: Page, accountId: string) {
    const { today } = todayAndYesterday()
    const row = {
      card_id: 'trade-1', journal_day: today, occurred_at: `${today}T10:42:00+03:30`, setup: null,
      figure: { net_minor: 94_200, r_hundredths: 200, r_n: 1 }, plan_adherence: 'YES', rr_hundredths: 200, symbol: 'XAUUSD', direction: 'LONG',
      entry: '4024.58', stop: '4020.00', target: '4033.74', swap_minor: -1_234, commission_minor: -7_000, closed_day: today,
    }
    await page.route('**/api/stats/accounts/**', async (route: Route) => {
      const response = await route.fetch()
      const report = (await response.json()) as Record<string, unknown>
      await route.fulfill({ response, json: { ...report, trades: [row] } })
    })
    await page.goto(`/#/stats?account=${accountId}`)
    const section = page.locator('[data-stats-section="trades"]')
    await section.locator('summary').click()
    return { section, net: section.locator('tr[data-trade="trade-1"] [data-cell="net"]') }
  }

  /**
   * **The open trade table scrolls inside its own frame, and its block stays inside the window** (UX-14, D-1202; BATCH 10's
   * finding: the block's one column grew to the table's width, so the frame never scrolled and the page did — 1176 px in a
   * 760-px window). At 390 and 760, in both projects. The rest of the page at 390 is not this case's (D-1202).
   */
  for (const width of [390, 760]) {
    test(`at ${String(width)} px the open trade table scrolls in its frame, its block inside the window`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 800 })
      const { section } = await tradesOf(page, await seeded(page, `Stats narrow ${String(width)} ${info.project.name}`))
      const frame = section.locator('[data-trade-scroll]')
      await expect(frame.locator('tr[data-trade="trade-1"]')).toBeVisible()
      expect(await frame.evaluate((element) => element.scrollWidth > element.clientWidth), 'the table scrolls inside its frame').toBe(true)
      const box = await section.boundingBox()
      expect(box, 'the trades block is laid out').not.toBeNull()
      expect(box?.x ?? -1, 'the block starts inside the window').toBeGreaterThanOrEqual(0)
      expect((box?.x ?? 0) + (box?.width ?? Infinity), 'the block ends inside the window').toBeLessThanOrEqual(width)
    })
  }

  // CHANGED BY HIS RULING (2026-12-05 13:58, STATS-EYE-1, D-1156): the eye is «آمار»'s own, ONE, beside the period — no
  // longer in the trades heading. The same states and the same money; where each case found the eye, it finds it there.
  test('shown by its own rules while the app reads another account’s: its money, and the page’s eye to hide it', async ({ page }, info) => {
    const other = await accountByApi(page, `Stats veil — the rules’ ${info.project.name}`, NO_RULES)
    const shown = await seeded(page, `Stats veil — shown ${info.project.name}`)
    await showBalanceDuringDay(page, shown)
    await openDayOf(page, other, todayAndYesterday().today) // the app's day rules are this other account's now
    const { section, net } = await tradesOf(page, shown)
    await expect(net).toContainText('942.00')
    await expect(section.locator('[data-veil-eye], [data-page-eye]')).toHaveCount(0)
    await expect(page.locator(`[data-stats-range] [data-page-eye="${shown}"]`)).toHaveAttribute('aria-label', 'Hide balance')
  })

  test('hidden by its own rules: «••••», and its own eye lifts it', async ({ page }, info) => {
    const hidden = await seeded(page, `Stats veil — hidden ${info.project.name}`)
    const { net } = await tradesOf(page, hidden)
    await expect(net).toHaveText('••••·+2.00R') // the money veiled, its R kept (D-667)
    await page.locator(`[data-stats-range] [data-page-eye="${hidden}"]`).click() // drawn once its own read has answered (D-1144)
    await expect(net).toContainText('942.00')
    // One look, wherever it was taken: its day page, reached without a reload, shows the balance it lifted (D-667's look).
    const { today } = todayAndYesterday()
    await page.evaluate((hash) => { window.location.hash = hash }, `#/accounts/${hidden}/${today.slice(0, 7)}?day=${today}`)
    await expect(page.locator('[data-balance-tile] [data-balance-eye]')).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('[data-balance-hidden]')).toHaveCount(0)
  })

  /**
   * **«آمار»'s own eye: ONE, beside the period, for every block** (STATS-EYE-1, D-1156; the owner's ruling 2026-12-05). The
   * seeded PROP account's balance is hidden by its rule. The eye's first press is the header's own look, counted once for
   * the day review; then the page's own hide (the look kept — the day page still shows what he lifted); then shown again
   * with no second look. Left hidden, the page remembers it: back on «آمار», hidden though the look is held. The table of
   * states is `day-rules/page-eye.test.ts`'s and `stats/stats-eye.test.ts`'s; this is the journey.
   */
  test('one eye beside the period hides every block’s money and remembers it; a hidden balance is lifted by one look', async ({ page }, info) => {
    const hidden = await seeded(page, `Stats eye — ${info.project.name}`)
    const { section, net } = await tradesOf(page, hidden)
    const eye = page.locator(`[data-stats-range] [data-page-eye="${hidden}"]`)
    await expect(eye).toHaveAttribute('aria-label', 'Show balance')
    await expect(page.locator('[data-page-eye], [data-veil-eye]')).toHaveCount(1) // one eye on the page: the period's
    await expect(net).toHaveText('••••·+2.00R')
    await eye.click() // the look — the header's own
    await expect(net).toContainText('942.00')
    await eye.click() // the page's own hide: the look kept
    await expect(net).toHaveText('••••·+2.00R')
    await expect(eye).toHaveAttribute('aria-label', 'Show balance')
    await eye.click() // shown again: no second look
    await expect(net).toContainText('942.00')
    const looks = await page.evaluate(() => Object.values(JSON.parse(window.localStorage.getItem('hamrah.balanceReveals') ?? '{}') as Record<string, number>))
    expect(looks).toEqual([1])
    await eye.click() // hidden again, and left so
    await expect(net).toHaveText('••••·+2.00R')

    const { today } = todayAndYesterday()
    await page.evaluate((hash) => { window.location.hash = hash }, `#/accounts/${hidden}/${today.slice(0, 7)}?day=${today}`)
    await expect(page.locator('[data-balance-tile] [data-balance-eye]')).toHaveAttribute('aria-pressed', 'false') // the look held
    await expect(page.locator('[data-balance-hidden]')).toHaveCount(0)
    await page.evaluate((hash) => { window.location.hash = hash }, `#/stats?account=${hidden}`)
    await section.locator('summary').click()
    await expect(net).toHaveText('••••·+2.00R') // remembered: the page's own hide, though the look is held
    await expect(eye).toHaveAttribute('aria-label', 'Show balance')
  })

  /**
   * **A chart says the trade under the pointer** (UX-13 item 5, D-1154): «امید ریاضی در طول زمان» with three trades of
   * the shorter window — the report's own, its rolling points put in (a journal cannot hold a closed trade without the
   * sync). The box follows the mouse and ← →, Esc hides it; behind the account's veil every value is R, «not known» where
   * the R is not, and no money; the curve's balance «••••». Which value and which side are `charts/pointer.test.ts`'s.
   */
  test('a chart says the trade under the pointer, by the mouse and by ← →; behind the veil, in R', async ({ page }, info) => {
    const { today, yesterday } = todayAndYesterday()
    const point = (k: number, day: string, net_minor: number, r_hundredths: number | null) => ({ k, day, mean: { net_minor, r_hundredths, r_n: 1 } })
    const rolling = { w20: [point(20, yesterday, 12_550, 30), point(21, today, -3_700, -100), point(22, today, 800, null)], w50: [] }
    await page.route('**/api/stats/accounts/**', async (route: Route) => {
      const response = await route.fetch()
      const report = (await response.json()) as Record<string, unknown>
      await route.fulfill({ response, json: { ...report, rolling } })
    })
    const frame = page.locator('[data-stats-section="rolling"] [data-chart-ltr]')
    const tooltip = frame.locator('[data-chart-tooltip]')

    const shown = await seeded(page, `Stats pointer — shown ${info.project.name}`)
    await showBalanceDuringDay(page, shown)
    // Both accounts before the page's first load: «آمار» reads its list of accounts once, so the hash-only goto below to an
    // account made after it found none and drew the journal's oldest instead — alone that was one of this spec's, hidden
    // alike, and the case passed; in the gate's shard 2 it was another spec's, with no trade (red in both projects, the gate
    // of 2026-12-05 on d0b47cb2). The title says which account is drawn, so a fallback cannot pass for it again.
    const hidden = await seeded(page, `Stats pointer — hidden ${info.project.name}`)
    await page.goto(`/#/stats?account=${shown}`)
    await expect(page.getByText(`Statistics — Stats pointer — shown ${info.project.name}`, { exact: true })).toBeVisible()
    await expect(frame).toBeVisible()
    await expect(tooltip).toHaveCount(0)
    // The chart stands below the 720-px window: a mouse sent to a box under the fold reaches no element. In view first.
    await frame.scrollIntoViewIfNeeded()
    const box = await frame.locator('svg').boundingBox()
    if (box === null) throw new Error('the rolling chart is not drawn')
    await page.mouse.move(box.x + 2, box.y + box.height / 2)
    await expect(tooltip).toContainText(`${yesterday} ·`)
    await expect(tooltip).toContainText('trade 20')
    await expect(tooltip).toContainText('+125.50')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 60) // off the chart: the box goes
    await expect(tooltip).toHaveCount(0)
    await frame.focus() // one Tab stop: the latest trade
    await expect(tooltip).toContainText('trade 22')
    await expect(tooltip).toContainText('+8.00')
    await page.keyboard.press('ArrowLeft')
    await expect(tooltip).toContainText('trade 21')
    await expect(tooltip).toContainText('−37.00')
    await page.keyboard.press('Escape')
    await expect(tooltip).toHaveCount(0)
    const curve = page.locator('[data-equity-chart] [data-chart-ltr]')
    await curve.focus() // the curve says its latest day too: every line's level
    await expect(curve.locator('[data-chart-tooltip]')).toContainText(`${today} ·`)
    await expect(curve.locator('[data-chart-row="Balance"]')).not.toContainText('••••')

    await page.goto(`/#/stats?account=${hidden}`)
    await expect(page.getByText(`Statistics — Stats pointer — hidden ${info.project.name}`, { exact: true })).toBeVisible()
    await expect(frame).toBeVisible()
    await frame.focus()
    await expect(tooltip).toContainText('trade 22')
    await expect(tooltip).toContainText('not known') // its R not known: never its money
    await page.keyboard.press('ArrowLeft')
    await expect(tooltip).toContainText('−1.00R')
    await page.keyboard.press('ArrowLeft')
    await expect(tooltip).toContainText('+0.30R')
    await expect(tooltip).not.toContainText('125.50')
    await curve.focus() // a balance has no R: «••••»
    await expect(curve.locator('[data-chart-row="Balance"]')).toHaveText('Balance ••••')
  })
})
