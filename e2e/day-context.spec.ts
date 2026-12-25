import { expect, test } from '@playwright/test'

import { accountByApi, openDayOf } from './account-api.ts'
import { pick } from './form-cases.ts'
import { blur, dialogClosed, openADay } from './helpers.ts'
import { todayAndYesterday } from './journal-api.ts'

/**
 * **«ساختار روز» and the size it weights** (CTX-1, D-559, D-560). The arithmetic is `shared/risk.ts`'s and
 * `shared/day-context/weights.ts`'s, held by their hand-computed tables; this spec holds what they cannot: the header
 * takes a call and its reason, a change is a second call with both times shown, and the calculator's size follows the
 * call in force — with every term of w on screen.
 *
 * By hand: 1.00% of 10,000.00 over a 5.00 stop is 10,000 × 100 × 100 / (500 × 10,000) = 20 hundredths, 0.20 lot. A
 * long on a down day is against it (× 0.50) → 0.10 lot, 0.50%; on a range day × 0.75 → 0.15 lot, 0.75%. The guard does
 * not run in a test, so the news and the drawdown are «unknown» and weigh 1.00 — said, not hidden.
 */
test('the day takes a call and a change of it, and the calculator sizes by the call in force', async ({ page }) => {
  await openADay(page, 'Day context')
  const header = page.locator('header[data-sticky-bar]')
  const toggle = header.locator('[data-day-context]')
  await expect(toggle).toHaveAttribute('data-day-context', 'UNSET')
  await expect(toggle).toContainText('Not set')

  // A call, with his reason: the choice opens one line for it, and Enter sets it.
  await toggle.getByRole('button', { name: 'Down' }).click()
  await toggle.locator('[data-context-note]').fill('below yesterday’s high')
  await toggle.locator('[data-context-note]').press('Enter')
  await expect(toggle).toHaveAttribute('data-day-context', 'DOWN')
  await expect(toggle.getByRole('button', { name: 'Down' })).toHaveAttribute('aria-pressed', 'true')
  await expect(toggle).toContainText('below yesterday’s high')

  async function sized(): Promise<{ volume: string; breakdown: ReturnType<typeof page.locator> }> {
    await blur(page)
    await page.keyboard.press('c')
    const dialog = page.getByRole('dialog')
    const box = (label: string) => dialog.getByLabel(label, { exact: true })
    await pick(page, 'Symbol', 'XAUUSD')
    await box('Entry').fill('4394.12')
    await box('Stop').fill('4389.12')
    const breakdown = dialog.locator('[data-weight-breakdown]')
    await expect(breakdown).not.toHaveAttribute('data-weight-breakdown', 'loading')
    return { volume: await box('Volume (lots)').inputValue(), breakdown }
  }

  const against = await sized()
  expect(against.volume).toBe('0.10')
  await expect(against.breakdown).toHaveAttribute('data-weight-breakdown', '5000')
  // The grade carries the context's part since PLAN-3 (D-837): against the context is C, weighed «C — against».
  await expect(against.breakdown.locator('[data-weight-factor="grade"]')).toContainText('×0.50')
  await expect(against.breakdown.locator('[data-weight-factor="grade"]')).toContainText('C · against the structure')
  await expect(against.breakdown.locator('[data-weight-factor="news"]')).toContainText('unknown')
  await expect(against.breakdown).toContainText('Base risk 1.00%')
  await expect(against.breakdown.locator('[data-weighted-risk]')).toHaveText('0.50%')
  await page.getByRole('dialog').getByText('Close', { exact: true }).click() // the footer's, not the × that shares its name
  await dialogClosed(page)

  // A change is a second call: the earlier stays, and the day reads as both, each at its time — in «Structure history ▸»,
  // collapsed until he opens it; the status line shows the call in force and its reason only (FIELD-1F, his answer Q2).
  await toggle.getByRole('button', { name: 'Range' }).click()
  await toggle.locator('[data-context-note]').press('Enter')
  await expect(toggle).toHaveAttribute('data-day-context', 'RANGE')
  await expect(toggle.locator('[data-context-status]')).not.toContainText('Down')
  const history = header.locator('[data-history-toggle="context"]')
  await expect(history).toHaveAttribute('aria-expanded', 'false')
  await expect(header.locator('[data-history-panel="context"]')).toHaveCount(0)
  await history.click()
  await expect(history).toHaveAttribute('aria-expanded', 'true')
  await expect(header.locator('[data-history-panel="context"] [data-change-row]')).toHaveText([/^\d\d:\d\d · Range$/, /^\d\d:\d\d · Down · below yesterday’s high$/])

  const range = await sized()
  expect(range.volume).toBe('0.15')
  await expect(range.breakdown.locator('[data-weighted-risk]')).toHaveText('0.75%')
})

/**
 * **A day naming two symbols takes a call on each** (DAY-SYMBOLS-1, D-1218): one row per symbol, each showing its own
 * call; a call made on one row never moves the other, both stand after a reload, and «Structure history» says whose each
 * call is. What reads them (R25/R26, the weight, the signals) is held by unit and integration tests (D-1221 … D-1223).
 */
test('a day naming two symbols takes a call on each row, and neither row moves the other', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Day context two symbols', { risk_pct_max_bp: null, rr_min_hundredths: null })
  for (const [context, symbol] of [['UP', 'XAUUSD'], ['DOWN', 'US30']] as const) {
    const response = await page.request.post(`/api/day-context/accounts/${accountId}/days/${today}`, { data: { context, note: '', source: 'OWNER', symbol } })
    expect(response.ok(), `the call was set: ${await response.text()}`).toBe(true)
  }
  await openDayOf(page, accountId, today)
  const header = page.locator('header[data-sticky-bar]')
  const row = (symbol: string) => header.locator(`[data-day-context][data-context-symbol="${symbol}"]`)
  await expect(header.locator('[data-day-context]')).toHaveCount(2)
  await expect(row('XAUUSD')).toHaveAttribute('data-day-context', 'UP')
  await expect(row('US30')).toHaveAttribute('data-day-context', 'DOWN')

  await row('US30').getByRole('button', { name: 'Range' }).click()
  await row('US30').locator('[data-context-note]').press('Enter')
  await expect(row('US30')).toHaveAttribute('data-day-context', 'RANGE')
  await expect(row('XAUUSD')).toHaveAttribute('data-day-context', 'UP')
  await row('XAUUSD').getByRole('button', { name: 'Down' }).click()
  await row('XAUUSD').locator('[data-context-note]').press('Enter')
  await expect(row('XAUUSD')).toHaveAttribute('data-day-context', 'DOWN')
  await expect(row('US30')).toHaveAttribute('data-day-context', 'RANGE')

  await page.reload()
  await expect(row('XAUUSD')).toHaveAttribute('data-day-context', 'DOWN')
  await expect(row('US30')).toHaveAttribute('data-day-context', 'RANGE')

  await header.locator('[data-history-toggle="context"]').click()
  const history = header.locator('[data-history-panel="context"]')
  await expect(history).toContainText('US30 · ')
  await expect(history).toContainText('XAUUSD · ')
})

/**
 * **«Accept» stands on the proposal's symbol's row only, and moves that row alone** (D-1218, D-1219). No test journal has a
 * 09:30 proposal (the signal pass needs MetaTrader), so the day's read is given one here; the press is checked as sent —
 * a PROPOSAL naming its symbol — and handed on as his own call, since the server rightly knows of no proposal.
 */
test('the 09:30 proposal is accepted on its own symbol’s row, and the other symbol’s call stays', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Day context proposal', { risk_pct_max_bp: null, rr_min_hundredths: null })
  for (const symbol of ['XAUUSD', 'US30']) {
    const response = await page.request.post(`/api/day-context/accounts/${accountId}/days/${today}`, { data: { context: 'UP', note: '', source: 'OWNER', symbol } })
    expect(response.ok(), `the call was set: ${await response.text()}`).toBe(true)
  }
  const proposal = { id: '00000000-0000-4000-8000-0000000000e1', account_id: accountId, broker_day: today, symbol: 'XAUUSD', label: 'DOWN', ratio_bp: -7_712, move_atr_hundredths: 1_190, m5_bars: 102, computed_at: `${today}T10:00:04+03:30` }
  const sent: unknown[] = []
  await page.route(/\/api\/day-context\/accounts\/[^/]+\/(?:today|days\/[^/]+)$/, async (route) => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as object
      sent.push(body)
      await route.continue({ postData: JSON.stringify({ ...body, source: 'OWNER' }) })
      return
    }
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json() as object), proposal } })
  })
  await openDayOf(page, accountId, today)
  const header = page.locator('header[data-sticky-bar]')
  const row = (symbol: string) => header.locator(`[data-day-context][data-context-symbol="${symbol}"]`)
  await expect(header.locator('[data-context-accept]')).toHaveCount(1)
  await expect(row('US30').locator('[data-context-proposal]')).toHaveCount(0)

  await row('XAUUSD').locator('[data-context-accept]').click()
  await expect(row('XAUUSD')).toHaveAttribute('data-day-context', 'DOWN')
  expect(sent).toEqual([{ context: 'DOWN', note: '', source: 'PROPOSAL', symbol: 'XAUUSD' }])
  await expect(row('US30')).toHaveAttribute('data-day-context', 'UP')
  await expect(header.locator('[data-context-accept]'), 'answered: nothing left to accept').toHaveCount(0)
})

test('a day with no call sizes at 1.00 and says so beside the size', async ({ page }) => {
  await openADay(page, 'Day context unset')
  await blur(page)
  await page.keyboard.press('c')
  const dialog = page.getByRole('dialog')
  await pick(page, 'Symbol', 'XAUUSD')
  await dialog.getByLabel('Entry', { exact: true }).fill('4394.12')
  await dialog.getByLabel('Stop', { exact: true }).fill('4389.12')
  await expect(dialog.getByLabel('Volume (lots)', { exact: true })).toHaveValue('0.20')
  await expect(dialog.locator('[data-context-reminder]')).toHaveText('Day structure not set — weight 1.00.')
})
