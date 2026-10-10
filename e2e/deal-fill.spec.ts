import { expect, test, type Page, type TestInfo } from '@playwright/test'

import FILL_EN from '../client/features/fill/locale/en.ts'
import { clockTime, instantDateOf } from '../client/features/cards/time.ts'
import { DEALS, SYNTHETIC_STOP_DEALS } from '../server/test-support/deals-snapshot.ts'
import { brokerClockFrom, occurredAtFor } from '../shared/broker-clock.ts'
import { dealOffersFor } from '../shared/deal-offers.ts'
import { localDay } from '../shared/time.ts'
import type { Card } from '../shared/schemas/card.ts'
import type { DealsSnapshot } from '../shared/schemas/deal.ts'
import type { Instrument } from '../shared/schemas/instrument.ts'
import { openDayOf } from './account-api.ts'
import { readForm } from './form-cases.ts'
import { screenVsRow } from './screen-vs-row.ts'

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

/**
 * @param taken the tickets a live `#trade` holds, as the route reads them with `ticketsHeldBy`.
 * @returns `holds`, which changes what the next read answers — **set explicitly by the test, never
 *   counted per request**: the panel legitimately reads more than once on mount, so a stub that flipped
 *   on the second read would be asserting a render count instead of a behaviour.
 */
async function serve(
  page: Page,
  login: number,
  taken: string[] = [],
  served: DealsSnapshot = DEALS,
): Promise<{ holds: (tickets: string[]) => void }> {
  const snapshot = { ...served, account: { ...served.account, number: login } }
  const clock = brokerClockFrom(snapshot.clock)
  let held = taken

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
        // This read measured its clock, so no stored measurement stands in for it (D-380).
        clock_from: null,
        window: { from: 1, to: 2 },
        // The route counts the deposits on the day (Addendum B); all ten of his are on the broker's 10-06.
        balance_deals_on_day: 10,
        // Through the route's own join (`dealOffersFor`), so the stop a row offers is paired with its
        // deal here exactly as the server would pair it — not by a rule written twice.
        // No kept history: the stub's journal has none, so each deal is placed by this read's own measurement (D-358).
        offers: dealOffersFor(snapshot, [XAUUSD], held, []),
      },
    }),
  )

  return {
    holds: (tickets) => {
      held = tickets
    },
  }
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

/**
 * **What the `#trade` form's time box must read for a deal** — the broker's stamp converted with the
 * measured offset, which for his 2026-10-06 history is `+03:00`.
 *
 * On his machine `DEAL:341997839` (broker `11:35:33`) is **12:05** and `DEAL:342074340` (broker
 * `14:46:13`) is **15:16** — the two the owner named on 2026-10-07, when the form opened at 11:57
 * instead: his wall clock at the press. It is derived rather than written as `'12:05'` so the spec does
 * not depend on the zone the server process happens to run in, exactly as `offers` above is derived
 * rather than reimplemented. The defect it fails on is unaffected: a wall clock is not this.
 */
const MEASURED_OFFSET_MINUTES = 180
const instantOf = (ticket: string): string => {
  const deal = DEALS.deals.find((row) => row.ticket === ticket)
  expect(deal, `${ticket} is in the snapshot`).toBeDefined()
  return occurredAtFor(deal?.broker_time_unix ?? 0, MEASURED_OFFSET_MINUTES)
}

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

  /**
   * **The stop and target the opening ORDER carried — none, on his terminal** (D-319, corrected on the
   * owner's ruling, 2026-10-08). He enters at market and sets the stop afterwards, so order `385735537`
   * holds `sl 0.00, tp 0.00` and the boxes open empty. The path that fills them is the synthetic test below.
   */
  await expect(dialog.getByLabel('Stop')).toHaveValue('')
  await expect(dialog.getByLabel('Target')).toHaveValue('')

  /**
   * **The time is the broker's instant in his offset, not the wall clock at the press** (21C) — the
   * defect the owner found on 2026-10-07, where this box read 11:57 for a deal stamped 11:35:33 at a
   * measured +03:00. The instant's own date is shown beside it, because a deal fill has one to correct.
   */
  const instant = instantOf(DEAL_IN)
  await expect(dialog.getByLabel('Time', { exact: true })).toHaveValue(clockTime(instant))
  await expect(dialog.getByLabel('Happened on')).toHaveValue(instantDateOf(instant, localDay()))

  /** MetaTrader has no opinion about why he took it. */
  await expect(dialog.getByLabel('Notes')).toHaveValue('')

  /**
   * **What the broker charged, on the form before the save** (23A) — a read-out, never a box, and the
   * whole form is then held against the row it writes: the one case where the three columns 21B exempted
   * hold values, so `screen-vs-row.ts`'s new entries compare something other than null with null.
   */
  await expect(dialog).toContainText('-0.07 USD')
  const screen = await readForm(page)

  await dialog.getByRole('button', { name: 'Add Trade' }).click()
  await expect(dialog).toBeHidden()

  const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${localDay()}`)).json()) as { cards: Card[] }
  const [saved] = day.cards
  expect(saved?.commission_minor).toBe(-7)
  expect(screenVsRow(screen, saved as Card, [XAUUSD]), 'what the screen showed at save, against the row').toEqual([])

  await page.reload()
  await page.getByRole('button', { name: 'Unfold all' }).click()

  // Scoped to the saved row, not the page: an unscoped match would also accept the panel still showing
  // these numbers, which is the assertion mistake §7's banner is about.
  const card = page.locator('ol > li').first()
  await expect(card).toContainText('XAUUSD')
  await expect(card).toContainText('4146.74')
  /** And the row keeps the instant: the form's value is what was saved, not overwritten on the way. */
  await expect(card).toContainText(clockTime(instant))
  /**
   * **And the broker's own clock and charge beside it** (23A, the owner's ask): `broker 11:35:33` under his
   * time — dated, because the stub files today's card for a deal the broker stamped on 2026-10-06 — and the
   * commission it took. Swap is a real 0.00, shown as such rather than hidden.
   */
  await expect(card).toContainText('broker 2026-10-06 11:35:33')
  await expect(card).toContainText('-0.07 USD')
  await expect(card).toContainText('0.00 USD')
})

/**
 * **SYNTHETIC — the 21C path kept proven** (D-319, the owner's ruling of 2026-10-08): the same deal, served with
 * an opening order that does carry SL 4141.49 / TP 4151.99 (`SYNTHETIC_STOP_DEALS`, the exit deal's stop
 * borrowed). His own order carried none; this is what the journal does when one does.
 */
test('an opening order’s stop reaches the form and gives the trade its risk (synthetic order)', async ({ page }, info) => {
  const login = loginFor(info)
  await serve(page, login, [], SYNTHETIC_STOP_DEALS)
  const accountId = await accountBoundTo(page, 'Synthetic stop', login)
  await openDayOf(page, accountId, localDay())
  await openFillPanel(page)

  await rowOf(page, DEAL_IN).getByRole('button', { name: FILL_EN.deals.fill }).click()
  const dialog = page.getByRole('dialog')

  /**
   * **The stop and target the opening ORDER carried** (21C) — a deal carries neither, and without them
   * the card has no risk and no R:R. `DEAL:341997839` names order `385735537` in its `order` field.
   */
  await expect(dialog.getByLabel('Stop')).toHaveValue('4141.49')
  await expect(dialog.getByLabel('Target')).toHaveValue('4151.99')

  await dialog.getByRole('button', { name: 'Add Trade' }).click()
  await expect(dialog).toBeHidden()
  await page.reload()
  await page.getByRole('button', { name: 'Unfold all' }).click()
  const card = page.locator('ol > li').first()

  /**
   * **The whole point of reading the order: the card has a risk.** Worked out by hand — entry 4146.74 less
   * the stop 4141.49 is 5.25 price units, and D-270 measured this symbol at `price × lots × 100` on his
   * broker, so `5.25 × 0.01 × 100` is **5.25 USD**. Before 21C the stop was empty and this figure did not
   * exist on a recorded trade at all.
   */
  await expect(card).toContainText('5.25')
})

/**
 * **The second deal the owner named**, for the same reason and with a different answer: broker 14:46:13
 * → 15:16 on his machine. One case proves the instant reaches the form; two prove it is *this* deal's
 * instant and not a constant.
 *
 * Its opening order is not among the ones whose stop he read, so this is also where an absent order
 * leaves the stop empty and the fill is still offered.
 */
test('a second deal opens at its own instant, with no stop when no order was read', async ({ page }, info) => {
  const login = loginFor(info)
  await serve(page, login)
  const accountId = await accountBoundTo(page, 'Deals second', login)
  await openDayOf(page, accountId, localDay())
  await openFillPanel(page)

  await rowOf(page, BIG_DEAL_IN).getByRole('button', { name: FILL_EN.deals.fill }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Time', { exact: true })).toHaveValue(clockTime(instantOf(BIG_DEAL_IN)))
  await expect(dialog.getByLabel('Entry')).toHaveValue('4173.53')
  await expect(dialog.getByLabel('Stop')).toHaveValue('')
  await expect(dialog.getByLabel('Target')).toHaveValue('')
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
  /**
   * **Present and disabled, not gone** (21C). The row was fillable a moment ago, so a control that is
   * there and dead says *done* where an absent one says *never offered* — and the row keeps its shape in
   * a list that is read by scanning (UX rule 9).
   */
  await expect(row.getByRole('button', { name: FILL_EN.deals.fill })).toBeDisabled()
})

/**
 * **A row says it is recorded the moment it is, with nothing pressed** (21C, the owner's third finding).
 *
 * **What this proves, said plainly:** the panel **asks again** after a save, with nothing pressed. The
 * reading is stubbed, so `holds` is set to what the real route would answer from the moment the card
 * exists — `ticketsHeldBy` finding the new `#trade` — and it is set *before* the save, because there is no
 * read in between and a stub that flipped on a request count would be asserting a render count instead.
 * Without the re-read the row keeps the control it had: the verdicts are the server's and the client marks
 * nothing.
 *
 * That the server really answers `ticket-taken` for a held ticket is pinned twice elsewhere:
 * `terminal-deals.integration.test.ts` against a real database, and the sibling test above.
 */
test('the row he just recorded says so immediately, with no Read again', async ({ page }, info) => {
  const login = loginFor(info)
  const deals = await serve(page, login)
  const accountId = await accountBoundTo(page, 'Deals rere' + String(login), login)
  await openDayOf(page, accountId, localDay())
  await openFillPanel(page)

  const row = rowOf(page, DEAL_IN)
  await row.getByRole('button', { name: FILL_EN.deals.fill }).click()

  deals.holds([DEAL_IN])
  await page.getByRole('dialog').getByRole('button', { name: 'Add Trade' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  // The panel is still open and the row is still listed — a list shorter than his History tab is one he
  // cannot check (D-287).
  await expect(page.getByRole('region', { name: FILL_EN.title })).toBeVisible()
  await expect(row).toContainText(DEAL_IN)
  await expect(row.getByRole('button', { name: FILL_EN.deals.fill })).toBeDisabled()
  await expect(row).toContainText('already on a #trade')
})

test('a symbol with no row is refused by name, and a closing deal is refused as a closing deal', async ({ page }, info) => {
  const login = loginFor(info)
  await serve(page, login)
  const accountId = await accountBoundTo(page, 'Deals refused', login)
  await openDayOf(page, accountId, localDay())
  await openFillPanel(page)

  /**
   * **The broker's exact string, because that string is the thing he has to map** (D-252). US30 stands in
   * for a symbol the journal has no row for: **this stub's instrument list is `[XAUUSD]` alone**, which is
   * what makes the refusal reachable here. On his own journal US30 has been offered since migration 0013
   * (day 22, D-307); this comment said otherwise until day 23A corrected it.
   */
  const us30 = rowOf(page, DEAL_US30)
  await expect(us30).toContainText('US30')
  await expect(us30.getByRole('button', { name: FILL_EN.deals.fill })).toHaveCount(0)

  /** Not an error: the other half of the position, which a `#result` will be filled from (day 23). */
  await expect(rowOf(page, DEAL_OUT).getByRole('button', { name: FILL_EN.deals.fill })).toHaveCount(0)

  /** And the gold opening beside them is still offered: a refusal is per row, never per panel. */
  await expect(rowOf(page, BIG_DEAL_IN).getByRole('button', { name: FILL_EN.deals.fill })).toHaveCount(1)

  /** His ten deposits are counted rather than dropped, so the list can be checked against History. */
  await expect(page.getByRole('region', { name: FILL_EN.title })).toContainText(
    '10 deposit and withdrawal rows',
  )
})
