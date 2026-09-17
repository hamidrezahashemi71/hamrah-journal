import { expect, test, type Page, type Request } from '@playwright/test'

import { SNAPSHOT } from '../server/test-support/terminal-snapshot.ts'
import type { TerminalReading } from '../shared/schemas/terminal.ts'

/**
 * **The MetaTrader page: what the terminal holds, displayed and wired to nothing** (day 16, D-241).
 *
 * The run's server is pointed at a connector that is never there (`playwright.config.ts`), so the first test is
 * the app most people have. The rest serve a hand-written snapshot through the browser, so the numbers on screen
 * can be checked against integers written by hand — `4394.12` is `439412` at scale 100 — whatever is running on
 * his desk.
 */

const PINNED_CONNECTOR = 'http://127.0.0.1:9'

async function serve(page: Page, reading: TerminalReading): Promise<void> {
  await page.route('**/api/terminal', (route) =>
    route.fulfill({ json: { connector_url: PINNED_CONNECTOR, reading } }),
  )
}

/**
 * Every request this page makes to the API, as `METHOD path`. Opening the page reads once — twice under `pnpm dev`,
 * where React's StrictMode runs the effect twice and the first read is aborted — so the specs assert what is read
 * and that nothing reads on its own, not a count that depends on the build.
 */
function apiRequests(page: Page): string[] {
  const seen: string[] = []
  page.on('request', (request: Request) => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/api/')) seen.push(`${request.method()} ${path}`)
  })
  return seen
}

test('with no connector, the page says so plainly — and the run really has none', async ({ page, request }) => {
  // §7's banner: assert what the harness believes about its own setup.
  const answer = (await (await request.get('/api/terminal')).json()) as { connector_url: string; reading: TerminalReading }
  expect(answer).toEqual({ connector_url: PINNED_CONNECTOR, reading: { state: 'absent', reason: 'connector' } })

  await page.goto('/#/terminal')
  await expect(page.getByRole('status')).toHaveText(
    "MetaTrader isn't reachable: the connector is not running. The journal works the same without it.",
  )
  await expect(page.getByRole('table')).toHaveCount(0)
  await expect(page.getByText('Reading the terminal…')).toHaveCount(0)
})

test('a closed terminal is named as such', async ({ page }) => {
  await serve(page, { state: 'absent', reason: 'terminal' })
  await page.goto('/#/terminal')
  await expect(page.getByRole('status')).toHaveText("MetaTrader isn't reachable: the terminal is closed or not logged in.")
})

test('orders and positions are listed with namespaced tickets and exact figures, and nothing but a GET is made', async ({ page }) => {
  const requests = apiRequests(page)
  await serve(page, { state: 'present', snapshot: SNAPSHOT })
  await page.goto('/#/terminal')

  await expect(page.getByText('Terminal account 12345678 · Alpari · Alpari-MT5-Demo · USD')).toBeVisible()
  await expect(page.locator('[data-mode="DEMO"]')).toHaveText('Demo')

  const orders = page.getByRole('region', { name: 'Pending orders' })
  const order = orders.locator('tr[data-ticket="ORDER:375371967"]')
  await expect(order.getByRole('cell')).toHaveText(['ORDER:375371967', 'XAUUSD', 'LongBUY_LIMIT', '0.20', '4394.12', '4384.12', '4414.12'])

  const positions = page.getByRole('region', { name: 'Open positions' })
  const position = positions.locator('tr[data-ticket="POSITION:375371968"]')
  await expect(position.getByRole('cell')).toHaveText(['POSITION:375371968', 'EURUSD', 'Short', '0.04', '1.16752', '—', '1.16252'])

  expect(requests.length).toBeGreaterThan(0)
  expect(new Set(requests)).toEqual(new Set(['GET /api/terminal']))
})

test('a stop-limit order shows its limit as the entry and the price that arms it beneath', async ({ page }) => {
  const [order] = SNAPSHOT.orders
  if (order === undefined) throw new Error('the fixture has an order')
  await serve(page, {
    state: 'present',
    snapshot: { ...SNAPSHOT, orders: [{ ...order, pending_type: 'SELL_STOP_LIMIT', direction: 'SHORT', entry_scaled: 439250, trigger_scaled: 439000 }] },
  })
  await page.goto('/#/terminal')
  await expect(page.locator('tr[data-ticket="ORDER:375371967"]').getByRole('cell').nth(4)).toHaveText('4392.50@ 4390.00')
})

test('an empty terminal says what is not there', async ({ page }) => {
  await serve(page, { state: 'present', snapshot: { ...SNAPSHOT, orders: [], positions: [] } })
  await page.goto('/#/terminal')
  await expect(page.getByText('No pending orders in the terminal.')).toBeVisible()
  await expect(page.getByText('No open positions in the terminal.')).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
})

test('an answer the app cannot read is an error, not absence', async ({ page }) => {
  await serve(page, { state: 'unreadable', detail: 'orders.0.entry_scaled: expected int' })
  await page.goto('/#/terminal')
  await expect(page.getByRole('alert')).toContainText('The connector answered in a form this app cannot read, so nothing is shown.')
  await expect(page.getByRole('status')).toHaveCount(0)
})

test('it reads again only when asked', async ({ page }) => {
  const requests = apiRequests(page)
  await serve(page, { state: 'absent', reason: 'connector' })
  await page.goto('/#/terminal')
  await expect(page.getByRole('status')).toBeVisible()
  const settled = requests.length
  await page.waitForTimeout(2000) // no timer re-reads it
  expect(requests).toHaveLength(settled)

  await page.getByRole('button', { name: 'Read again' }).click()
  await expect.poll(() => requests.length).toBe(settled + 1)
  await expect(page.getByRole('status')).toBeVisible()
  expect(new Set(requests)).toEqual(new Set(['GET /api/terminal']))
})

test.describe('on the light theme', () => {
  test.use({ colorScheme: 'light' })

  test('the list is legible', async ({ page }) => {
    await serve(page, { state: 'present', snapshot: SNAPSHOT })
    await page.goto('/#/terminal')
    const cell = page.locator('tr[data-ticket="ORDER:375371967"]').getByRole('cell').nth(4)
    await expect(cell).toHaveText('4394.12')
    const [text, ground] = await cell.evaluate((element) => [
      getComputedStyle(element).color,
      getComputedStyle(document.body).backgroundColor,
    ])
    expect(text).not.toBe(ground)
  })
})
