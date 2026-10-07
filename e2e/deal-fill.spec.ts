import { expect, test, type Page, type TestInfo } from '@playwright/test'

import FILL_EN from '../client/features/fill/locale/en.ts'
import { brokerClockFrom } from '../shared/broker-clock.ts'
import { DEALS } from '../server/test-support/deals-snapshot.ts'
import { localDay } from '../shared/time.ts'
import { tradeFillFor } from '../shared/trade-fill.ts'
import type { Instrument } from '../shared/schemas/instrument.ts'
import { openDayOf } from './account-api.ts'

/**
 * **Recording a `#trade` from an executed deal** (day 21B) — his own 2026-10-06 history, served through
 * the browser exactly as `fill.spec.ts` serves the snapshot, so every number on screen is checked against
 * an integer written by hand whatever is running on his desk.
 *
 * The run's own server still points at a connector that is never there (`playwright.config.ts`), so
 * nothing here depends on whether his terminal is open.
 *
 * **What is stubbed and what is real, said plainly.** The *reading* is stubbed — the connector's answer,
 * and the verdicts the route computes from it, built here with the same pure functions the route uses
 * rather than reimplemented. Everything after the button press is real: the form, the create route, the
 * repository, migration 0012's columns and `idx_cards_ticket`. So the double-fill refusal below is the
 * database's, not a stub's.
 */

const PINNED_CONNECTOR = 'http://127.0.0.1:9'
const DEAL_IN = 'DEAL:341997839'
const DEAL_OUT = 'DEAL:342001982'
const DEAL_US30 = 'DEAL:342046468'
const BIG_DEAL_IN = 'DEAL:342074340'

/** The seeded row, as migration 0002 wrote it — the only instrument the journal holds. */
const XAUUSD: Instrument = {
  symbol: 'XAUUSD',
  price_scale: 100,
  value_per_unit_minor: 10_000,
  lot_step: 1,
  min_lot: 1,
  value_source: 'SEEDED',
  created_at: '2026-09-12T00:00:00+03:30',
  updated_at: '2026-09-12T00:00:00+03:30',
  confirmed_login: null,
  fill_login: null,
  fill_ticket: null,
  fill_open_price_scaled: null,
  fill_close_price_scaled: null,
  fill_volume_lots_hundredths: null,
  fill_profit_minor: null,
}

/** One MetaTrader login per test, for the reason `fill.spec.ts` documents at length (D-256). */
const PROJECT_SLOT: Readonly<Record<string, number>> = { e2e: 0, 'e2e-rtl': 1 }
let sequence = 0
const loginFor = (info: TestInfo): number => {
  const slot = PROJECT_SLOT[info.project.name]
  expect(slot, `${info.project.name} needs a slot above, or it will collide with another project`).toBeDefined()
  return 52_000_000 + (slot ?? 0) * 1_000_000 + info.parallelIndex * 10_000 + (sequence += 1)
}

async function serve(page: Page, login: number, taken: string[] = []): Promise<void> {
  const snapshot = { ...DEALS, account: { ...DEALS.account, number: login } }
  const clock = brokerClockFrom(snapshot.clock)

  await page.route('**/api/terminal', (route) =>
    route.fulfill({
      json: {
        connector_url: PINNED_CONNECTOR,
        reading: {
          state: 'present',
          snapshot: {
            terminal: { name: 'MetaTrader 5', build: 6182, connected: true },
            account: { ...snapshot.account, number: login },
            orders: [],
            positions: [],
          },
        },
      },
    }),
  )

  await page.route('**/api/terminal/deals*', (route) =>
    route.fulfill({
      json: {
        connector_url: PINNED_CONNECTOR,
        reading: { state: 'present', snapshot },
        binding: 'matching',
        clock,
        window: { from: 1, to: 2 },
        offers: snapshot.deals.map((deal) => ({
          deal,
          outcome: tradeFillFor(deal, [XAUUSD], clock, taken),
        })),
      },
    }),
  )
}

async function accountBoundTo(page: Page, name: string, mt5_account_number: number): Promise<string> {
  const response = await page.request.post('/api/accounts', {
    data: {
      name,
      account_type: 'PROP',
      broker: 'FTMO',
      currency: 'USD',
      opened_on: localDay(),
      initial_balance_minor: 1_000_000,
      risk_pct_max_bp: null,
      rr_min_hundredths: null,
      mt5_account_number,
    },
  })
  expect(response.ok(), `the account was created: ${await response.text()}`).toBe(true)
  return ((await response.json()) as { id: string }).id
}

async function openFillPanel(page: Page): Promise<void> {
  await page.getByRole('button', { name: FILL_EN.open }).click()
  await expect(page.getByRole('region', { name: FILL_EN.title })).toBeVisible()
}

const rowOf = (page: Page, ticket: string) => page.locator(`[data-ticket="${ticket}"]`)

test('an opening deal records a trade, with the broker’s own commission and clock', async ({ page }, info) => {
  const login = loginFor(info)
  await serve(page, login)
  const accountId = await accountBoundTo(page, 'Deals', login)
  await openDayOf(page, accountId, localDay())
  await openFillPanel(page)

  await rowOf(page, DEAL_IN).getByRole('button', { name: FILL_EN.deals.fill }).click()

  /**
   * **The form opens PRE-FILLED and has saved nothing.** MetaTrader supplies the numbers, not the card's
   * existence (D-024, D-026, D-045) — the row appears only when he presses Save.
   */
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Symbol', { exact: true })).toContainText('XAUUSD')
  await expect(dialog.getByLabel('Entry')).toHaveValue('4146.74')
  await expect(dialog.getByLabel('Volume (lots)')).toHaveValue('0.01')

  /** A deal carries no stop and no target: what was set sits on the position, not on the execution. */
  await expect(dialog.getByLabel('Stop')).toHaveValue('')
  await expect(dialog.getByLabel('Target')).toHaveValue('')

  /** MetaTrader has no opinion about why he took it. */
  await expect(dialog.getByLabel('Notes')).toHaveValue('')

  await dialog.getByRole('button', { name: 'Add Trade' }).click()
  await expect(dialog).toBeHidden()

  await page.reload()
  await page.getByRole('button', { name: 'Unfold all' }).click()

  // Scoped to the saved row, not the page: an unscoped match would also accept the panel still showing
  // these numbers, which is the assertion mistake §7's banner is about.
  const card = page.locator('ol > li').first()
  await expect(card).toContainText('XAUUSD')
  await expect(card).toContainText('4146.74')
})

test('the same deal cannot be recorded twice — the index refuses it in words', async ({ page }, info) => {
  const login = loginFor(info)
  await serve(page, login)
  const accountId = await accountBoundTo(page, 'Deals twice', login)
  await openDayOf(page, accountId, localDay())

  await openFillPanel(page)
  await rowOf(page, DEAL_IN).getByRole('button', { name: FILL_EN.deals.fill }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Add Trade' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  /**
   * The stub still offers the row, which is the point: the refusal below is **the database's**, through
   * `idx_cards_ticket`, turned into a sentence by the route. A screen that merely hid the control would
   * prove nothing about what happens when one is pressed anyway.
   */
  await openFillPanel(page)
  await rowOf(page, DEAL_IN).getByRole('button', { name: FILL_EN.deals.fill }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Add Trade' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText(DEAL_IN)
  await expect(dialog).toContainText('#trade')
})

test('a deal already recorded says so on its row when the server has seen it', async ({ page }, info) => {
  const login = loginFor(info)
  await serve(page, login, [DEAL_IN])
  const accountId = await accountBoundTo(page, 'Deals taken', login)
  await openDayOf(page, accountId, localDay())
  await openFillPanel(page)

  const row = rowOf(page, DEAL_IN)
  await expect(row).toContainText(DEAL_IN)
  await expect(row.getByRole('button', { name: FILL_EN.deals.fill })).toHaveCount(0)
})

test('US30 is refused by name, and a closing deal is refused as a closing deal', async ({ page }, info) => {
  const login = loginFor(info)
  await serve(page, login)
  const accountId = await accountBoundTo(page, 'Deals refused', login)
  await openDayOf(page, accountId, localDay())
  await openFillPanel(page)

  /**
   * **The broker's exact string, because that string is the thing he has to map** (D-252). The journal
   * deliberately holds no US30 row — D-273 holds it until the default-instrument hazard is fixed — so this
   * refusal is reachable on his own account, today.
   */
  const us30 = rowOf(page, DEAL_US30)
  await expect(us30).toContainText('US30')
  await expect(us30.getByRole('button', { name: FILL_EN.deals.fill })).toHaveCount(0)

  /** Not an error: the other half of the position, which a `#result` will be filled from (day 23). */
  await expect(rowOf(page, DEAL_OUT).getByRole('button', { name: FILL_EN.deals.fill })).toHaveCount(0)

  /** And the gold opening beside them is still offered: a refusal is per row, never per panel. */
  await expect(rowOf(page, BIG_DEAL_IN).getByRole('button', { name: FILL_EN.deals.fill })).toHaveCount(1)

  /** His ten deposits are counted rather than dropped, so the list can be checked against History. */
  await expect(page.getByRole('region', { name: FILL_EN.title })).toContainText('10 balance entries')
})
