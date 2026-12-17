import { expect, test, type Page, type Request } from '@playwright/test'

import { SNAPSHOT } from '../server/test-support/terminal-snapshot.ts'
import type { TerminalReading } from '../shared/schemas/terminal.ts'
import { openADay } from './helpers.ts'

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

/** The MetaTrader reading's own landmark, so "the page's status" is never two elements (day 19). */
const TERMINAL_REGION = 'MetaTrader'

/**
 * XAUUSD's fill form, by its full name. Scoped by symbol since day 22: with US30 beside it, the unscoped
 * `Confirm from a real fill` was two landmarks with one name, and a lookup by it matched either.
 */
const FILL_REGION = 'Confirm from a real fill — XAUUSD'

/**
 * Whose definitions the page lists (0027): the journal account the terminal is logged in to. Null in the day-16
 * specs, where the subject is the terminal's own reading.
 */
const ACCOUNT = { id: 'acc-alpari', name: 'Alpari' }

/** The XAUUSD row as migration 0002 wrote it, 0010 left it and 0027 carried it over to an account. */
const JOURNAL_ROW = {
  account_id: ACCOUNT.id, symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10000, lot_step: 1, min_lot: 1,
  value_source: 'SEEDED', confirmed_login: null,
  // 0011's six, NULL on the seeded row. Written out because the server always sends them and a
  // fixture that omitted them would test the screen against a row shape that cannot occur.
  fill_login: null, fill_ticket: null, fill_open_price_scaled: null, fill_close_price_scaled: null,
  fill_volume_lots_hundredths: null, fill_profit_minor: null,
  // 0027's six, NULL on a row carried over from before definitions were per account: no reading was kept.
  spec_server: null, spec_login: null, spec_contract_value_per_unit_minor: null, spec_tick_value_per_unit_minor: null,
  max_lot: null, spec_read_at: null,
  // 0094's two, NULL until he types a frame on Settings.
  risk_per_trade_bp: null, day_loss_max_bp: null,
  created_at: '2026-09-12T00:00:00+03:30', updated_at: '2026-09-12T00:00:00+03:30',
}

/**
 * The comparison as the server computes it for **his real broker** — the tick pair derives 1000, the
 * contract size derives 10000, and `shared/instrument-spec.ts` refuses. Written out here rather than
 * imported so the screen is checked against integers a person wrote (the file's own rule, above).
 */
const REFUSED_COMPARISON = {
  verdict: 'refused',
  fields: [
    { field: 'price_scale', broker: 100, journal: 100, equal: true },
    { field: 'value_per_unit_minor', broker: 1000, journal: 10000, equal: false },
    { field: 'lot_step', broker: 1, journal: 1, equal: true },
    { field: 'min_lot', broker: 1, journal: 1, equal: true },
  ],
  refusals: [{ reason: 'contract-size-disagrees', fromTickValue: 1000, fromContractSize: 10000 }],
}

/**
 * US30's row as migration 0013 seeds it, and the comparison the server computes for it on his broker
 * (D-274): every figure agrees, because the tick pair (0.1 / 0.1 x 100) and the contract size (1.0 x 100)
 * both derive 100 — the first row whose `symbol_info` agrees with the journal at all.
 */
const US30_ROW = {
  ...JOURNAL_ROW,
  symbol: 'US30', price_scale: 10, value_per_unit_minor: 100,
  created_at: '2026-10-08T00:00:00+03:30', updated_at: '2026-10-08T00:00:00+03:30',
}

const US30_COMPARISON = {
  verdict: 'confirmable',
  fields: [
    { field: 'price_scale', broker: 10, journal: 10, equal: true },
    { field: 'value_per_unit_minor', broker: 100, journal: 100, equal: true },
    { field: 'lot_step', broker: 1, journal: 1, equal: true },
    { field: 'min_lot', broker: 1, journal: 1, equal: true },
  ],
  refusals: [],
}

const AGREEING_COMPARISON = {
  verdict: 'confirmable',
  fields: REFUSED_COMPARISON.fields.map((field) =>
    field.field === 'value_per_unit_minor' ? { ...field, broker: 10000, equal: true } : field,
  ),
  refusals: [],
}

async function serveInstruments(page: Page, body: unknown): Promise<void> {
  await page.route('**/api/terminal/instruments', (route) => route.fulfill({ json: body }))
}

/**
 * No instruments, so the day-16 specs below stay about the day-16 page. The specification section renders
 * its own `status` and `alert` elements, and those specs assert on the *page's* — an empty list keeps the
 * subject of each test the thing it was written to check.
 */
async function serveNoInstruments(page: Page): Promise<void> {
  await serveInstruments(page, { connector_url: PINNED_CONNECTOR, account: null, instruments: [] })
}

/** One instrument's answer, with the fields a test does not care about filled in. */
function instrumentAnswer(overrides: Record<string, unknown> = {}) {
  return {
    connector_url: PINNED_CONNECTOR,
    account: ACCOUNT,
    instruments: [{
      instrument: JOURNAL_ROW,
      reading: { state: 'absent', reason: 'connector' },
      comparison: null,
      cards_priced_by_it: 11,
      ...overrides,
    }],
  }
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
  // Each landmark says exactly one thing, exactly: the reading's own absence and the specification's.
  // Both being on screen is the correct answer for a machine with no connector, and the region is what
  // lets each be asserted in full rather than as "some element somewhere has this text".
  await expect(page.getByRole('region', { name: TERMINAL_REGION }).getByRole('status')).toHaveText(
    "MetaTrader isn't reachable: the connector is not running. The journal works the same without it.",
  )
  // No terminal, so no login, so no account whose definitions to list (0027: a definition is one account's — until
  // INSTR-1 this listed the journal's two global rows). Unmocked: the server's own answer names no account and no
  // row, and the page neither lists a specification nor offers to define one for nobody.
  const listed = (await (await request.get('/api/terminal/instruments')).json()) as { account: unknown; instruments: unknown[] }
  expect(listed).toMatchObject({ account: null, instruments: [] })
  await expect(page.getByRole('region', { name: /^Instrument specification/ })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Symbol definitions' })).toHaveCount(0)
  await expect(page.getByRole('table')).toHaveCount(0)
  await expect(page.getByText('Reading the terminal…')).toHaveCount(0)
})

/**
 * One specification per definition of the terminal's account — US30 first, as `ORDER BY symbol` lists them — and a
 * specification that could not be read says so in its own region. Mocked since INSTR-1: the e2e server has no
 * terminal, so it names no account and lists no row (the test above).
 */
test('each definition has its own specification region, and one that cannot be read says so', async ({ page }) => {
  await serve(page, { state: 'absent', reason: 'connector' })
  const unread = { reading: { state: 'absent', reason: 'connector' }, comparison: null, cards_priced_by_it: 0 }
  await serveInstruments(page, { connector_url: PINNED_CONNECTOR, account: ACCOUNT, instruments: [{ instrument: US30_ROW, ...unread }, { instrument: JOURNAL_ROW, ...unread }] })
  await page.goto('/#/terminal')

  await expect(page.getByRole('region', { name: /^Instrument specification/ })).toHaveCount(2)
  for (const symbol of ['US30', 'XAUUSD']) {
    await expect(page.getByRole('region', { name: `Instrument specification — ${symbol}` }).getByRole('status')).toHaveText(
      'The specification cannot be read: the connector is not running.',
    )
  }
})

test('a closed terminal is named as such', async ({ page }) => {
  await serve(page, { state: 'absent', reason: 'terminal' })
  await page.goto('/#/terminal')
  await expect(page.getByRole('region', { name: TERMINAL_REGION }).getByRole('status')).toHaveText("MetaTrader isn't reachable: the terminal is closed or not logged in.")
})

test('orders and positions are listed with namespaced tickets and exact figures, and nothing but a GET is made', async ({ page }) => {
  const requests = apiRequests(page)
  await serve(page, { state: 'present', snapshot: SNAPSHOT })
  await serveNoInstruments(page)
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
  // The sidebar's account list (UX-1, D-367), the shell's two Settings lists (SET-1, D-514) and his open reminders
  // (FIELD-1C, D-588) are the requests that are not the terminal's — reads of the journal, made on every page.
  expect(new Set(requests)).toEqual(new Set(['GET /api/accounts', 'GET /api/setups', 'GET /api/ai-sources', 'GET /api/reminders', 'GET /api/terminal', 'GET /api/terminal/instruments', 'GET /api/checklist']))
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
  const terminal = page.getByRole('region', { name: TERMINAL_REGION })
  await expect(terminal.getByRole('alert')).toContainText('The connector answered in a form this app cannot read, so nothing is shown.')
  await expect(terminal.getByRole('status')).toHaveCount(0)
})

test('it reads again only when asked', async ({ page }) => {
  const requests = apiRequests(page)
  await serve(page, { state: 'absent', reason: 'connector' })
  await serveNoInstruments(page)
  await page.goto('/#/terminal')
  const terminal = page.getByRole('region', { name: TERMINAL_REGION })
  await expect(terminal.getByRole('status')).toBeVisible()
  const settled = requests.length
  await page.waitForTimeout(2000) // no timer re-reads it
  expect(requests).toHaveLength(settled)

  // One press, three reads: the snapshot, the instrument specifications and the checklist (TERM-1). The property this
  // test is about is unchanged - nothing reads on its own, and a read happens only when he asks.
  await page.getByRole('button', { name: 'Read again' }).click()
  await expect.poll(() => requests.length).toBe(settled + 3)
  await expect(terminal.getByRole('status')).toBeVisible()
  expect(new Set(requests)).toEqual(new Set(['GET /api/accounts', 'GET /api/setups', 'GET /api/ai-sources', 'GET /api/reminders', 'GET /api/terminal', 'GET /api/terminal/instruments', 'GET /api/checklist']))
})

test.describe('the instrument specification (day 19)', () => {
  test('shows his broker beside the journal, refuses it, and offers nothing to press', async ({ page }) => {
    await serve(page, { state: 'absent', reason: 'connector' })
    await serveInstruments(page, instrumentAnswer({
      reading: { state: 'present', spec: {} },
      comparison: REFUSED_COMPARISON,
    }))
    await page.goto('/#/terminal')

    const section = page.getByRole('region', { name: 'Instrument specification — XAUUSD' })
    await expect(section).toBeVisible()

    // The one figure that disagrees, and both sides of it, read off the screen.
    const row = section.locator('tr[data-field="value_per_unit_minor"]')
    await expect(row).toHaveAttribute('data-equal', 'false')
    await expect(row.getByRole('cell')).toHaveText(['Value of one price unit, per lot', '1000', '10000'])
    await expect(section.locator('tr[data-field="price_scale"]')).toHaveAttribute('data-equal', 'true')

    // The broker's own contradiction, named rather than summarised - and the sentence that stands
    // between a press and a silent rewrite of his own history. The count is whatever the server
    // counted; this fixture says 11 so the screen can be read, not because 11 is a fact.
    // Both are alerts, so each is located by its own text.
    await expect(section.getByText(
      'MetaTrader contradicts itself: its tick value works out to 1000 while its contract size works out to 10000.',
    )).toBeVisible()
    await expect(section.getByText('Changing this changes the risk shown on 11 existing cards.')).toBeVisible()
    await expect(section.getByRole('alert')).toHaveCount(2)
    await expect(section.getByRole('button', { name: 'Confirm from MetaTrader' })).toHaveCount(0)
  })

  /**
   * **Both rows in one render — the proof day 22 promised** (D-274). US30 is the first instrument whose
   * `symbol_info` agrees with the journal, so it is the first ever to show `Confirm from MetaTrader`;
   * XAUUSD, in the same render, still shows its broker's contradiction and no button. Each is asserted
   * inside its own region, so neither can pass on the other's text.
   */
  test('US30 offers the MetaTrader confirm while XAUUSD, beside it, still refuses', async ({ page }) => {
    await serve(page, { state: 'absent', reason: 'connector' })
    await serveInstruments(page, {
      connector_url: PINNED_CONNECTOR,
      account: ACCOUNT,
      instruments: [
        { instrument: US30_ROW, reading: { state: 'present', spec: {} }, comparison: US30_COMPARISON, cards_priced_by_it: 0 },
        { instrument: JOURNAL_ROW, reading: { state: 'present', spec: {} }, comparison: REFUSED_COMPARISON, cards_priced_by_it: 11 },
      ],
    })
    await page.goto('/#/terminal')

    const specs = page.getByRole('region', { name: /^Instrument specification/ })
    await expect(specs).toHaveCount(2)
    await expect(specs.first(), 'US30 first: `ORDER BY symbol`').toHaveAccessibleName('Instrument specification — US30')

    const us30 = page.getByRole('region', { name: 'Instrument specification — US30' })
    await expect(us30.locator('tr[data-field="value_per_unit_minor"]').getByRole('cell')).toHaveText(['Value of one price unit, per lot', '100', '100'])
    await expect(us30.getByRole('button', { name: 'Confirm from MetaTrader' })).toBeVisible()
    await expect(us30.getByText('MetaTrader contradicts itself', { exact: false })).toHaveCount(0)

    const gold = page.getByRole('region', { name: 'Instrument specification — XAUUSD' })
    await expect(gold.getByText(
      'MetaTrader contradicts itself: its tick value works out to 1000 while its contract size works out to 10000.',
    )).toBeVisible()
    await expect(gold.getByRole('button', { name: 'Confirm from MetaTrader' })).toHaveCount(0)

    // And the two fill forms are two landmarks with two names (§3c).
    await expect(page.getByRole('region', { name: /^Confirm from a real fill — / })).toHaveCount(2)
  })

  test('offers the confirm only when every figure matches, and writes just once', async ({ page }) => {
    const posted: string[] = []
    await serve(page, { state: 'absent', reason: 'connector' })
    await serveInstruments(page, instrumentAnswer({
      reading: { state: 'present', spec: {} },
      comparison: AGREEING_COMPARISON,
    }))
    await page.route('**/api/terminal/instruments/XAUUSD/confirm', (route) => {
      posted.push(route.request().method())
      return route.fulfill({ json: { ...JOURNAL_ROW, value_source: 'MT5' } })
    })
    await page.goto('/#/terminal')

    const section = page.getByRole('region', { name: 'Instrument specification — XAUUSD' })
    await expect(section.getByText('changes the risk shown on')).toHaveCount(0)
    await section.getByRole('button', { name: 'Confirm from MetaTrader' }).click()
    await expect.poll(() => posted).toEqual(['POST'])
  })

  /**
   * **The second control, on the screen** (day 20). It is offered *while* the specification comparison
   * refuses, which is the entire reason it exists: on his broker that refusal is permanent (D-259), so a
   * control gated on the verdict above would be one he could never reach.
   *
   * The posted payload is read off the wire and checked against integers written by hand — `4146.74` is
   * `414674` at scale 100, `0.01` lot is `1`, `$5.26` is `526` — the same rule as every figure here.
   */
  test('confirms from a real fill even while the broker contradicts itself', async ({ page }) => {
    const posted: unknown[] = []
    await serve(page, { state: 'absent', reason: 'connector' })
    await serveInstruments(page, instrumentAnswer({
      reading: { state: 'present', spec: { account_login: 53196379 } },
      comparison: REFUSED_COMPARISON,
    }))
    await page.route('**/api/terminal/instruments/XAUUSD/confirm-fill', (route) => {
      posted.push(route.request().postDataJSON())
      return route.fulfill({ json: { ...JOURNAL_ROW, value_source: 'MANUAL' } })
    })
    await page.goto('/#/terminal')

    const fill = page.getByRole('region', { name: FILL_REGION })
    // Offered despite the refusal above — asserted before anything is typed, because this is the claim.
    await expect(fill.getByRole('button', { name: 'Confirm from this fill' })).toBeVisible()

    await fill.getByLabel('Position ticket').fill('385735537')
    await fill.getByLabel('Lots').fill('0.01')
    await fill.getByLabel('Opened at').fill('4146.74')
    await fill.getByLabel('Closed at').fill('4152.00')
    await fill.getByLabel('Profit').fill('5.26')
    await fill.getByRole('button', { name: 'Confirm from this fill' }).click()

    await expect.poll(() => posted).toEqual([{
      login: 53196379,
      ticket: 'POSITION:385735537',
      open_price_scaled: 414674,
      close_price_scaled: 415200,
      volume_lots_hundredths: 1,
      profit_minor: 526,
    }])
  })

  /** The profit box says profit, and the hint says why — his own balance moved 5.12, not 5.26. */
  test('tells him the profit is not the balance change', async ({ page }) => {
    await serve(page, { state: 'absent', reason: 'connector' })
    await serveInstruments(page, instrumentAnswer({
      reading: { state: 'present', spec: { account_login: 53196379 } },
      comparison: REFUSED_COMPARISON,
    }))
    await page.goto('/#/terminal')

    await expect(page.getByRole('region', { name: FILL_REGION })).toContainText(
      'The trade’s own profit, not the change in your balance',
    )
  })

  /**
   * **A box that will not read names itself, and the error is really announced** (day 20).
   *
   * `toHaveAccessibleDescription` rather than "the text is on screen": the first cut of this form
   * spread the `Field` render-prop's ids straight onto the input, so `describedBy` landed as an unknown
   * DOM prop and **`aria-describedby` was never set at all** — the message was visible and attached to
   * nothing. React said so in the console and no assertion did, which is §7's banner in miniature. This
   * is the assertion that would have.
   */
  test('names the box that will not read, and announces why', async ({ page }) => {
    const posted: unknown[] = []
    await serve(page, { state: 'absent', reason: 'connector' })
    await serveInstruments(page, instrumentAnswer({
      reading: { state: 'present', spec: { account_login: 53196379 } },
      comparison: REFUSED_COMPARISON,
    }))
    await page.route('**/api/terminal/instruments/XAUUSD/confirm-fill', (route) => {
      posted.push(route.request().postDataJSON())
      return route.fulfill({ json: JOURNAL_ROW })
    })
    await page.goto('/#/terminal')

    const fill = page.getByRole('region', { name: FILL_REGION })
    await fill.getByLabel('Position ticket').fill('385735537')
    await fill.getByLabel('Lots').fill('0.01')
    // Gold is quoted to two decimals, so this is refused rather than rounded on his behalf (D-097).
    await fill.getByLabel('Opened at').fill('4146.745')
    await fill.getByLabel('Closed at').fill('4152.00')
    await fill.getByLabel('Profit').fill('5.26')
    await fill.getByRole('button', { name: 'Confirm from this fill' }).click()

    await expect(fill.getByLabel('Opened at')).toHaveAccessibleDescription(
      'This is quoted to 2 decimal places',
    )
    // And nothing was sent: the journal is not asked about a fill the screen could not read.
    await expect.poll(() => posted).toEqual([])
  })

  /** No terminal, no login to assert the claim against — so the form is not offered at all. */
  test('does not offer the fill form when no terminal answered', async ({ page }) => {
    await serve(page, { state: 'absent', reason: 'connector' })
    await serveInstruments(page, instrumentAnswer())
    await page.goto('/#/terminal')

    const fill = page.getByRole('region', { name: FILL_REGION })
    await expect(fill.getByRole('button', { name: 'Confirm from this fill' })).toHaveCount(0)
    await expect(fill.getByRole('status')).toContainText('Open MetaTrader and log in to the account')
  })

  test('a conversion the broker made impossible is not shown as the app being broken', async ({ page }) => {
    await serve(page, { state: 'absent', reason: 'connector' })
    await serveInstruments(page, instrumentAnswer({
      reading: { state: 'refused', detail: 'volume 0.001 lots is not a whole hundredth of a lot' },
    }))
    await page.goto('/#/terminal')

    const section = page.getByRole('region', { name: 'Instrument specification — XAUUSD' })
    await expect(section.getByRole('status')).toContainText('cannot be converted exactly')
    await expect(section.getByRole('alert')).toHaveCount(0)
  })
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

/**
 * **«آیا همه‌چیز وصل است؟», opened by the root-cause line's button** (TERM-1 items 3–4, D-833): the page lands on the
 * instrument row, focused, and that row says what will confirm the account's first symbol — by itself, with the proof's
 * least payout in his terms. Mocked: the e2e server has no terminal. The row logic itself is `checklist/rows.test.ts`'.
 */
test('the checklist opens on its instrument row, which says the first trade confirms it by itself', async ({ page }) => {
  const terminalAccount = { ...SNAPSHOT.account, number: 53238766 }
  const bound = { id: ACCOUNT.id, name: 'Alpari-25K-FeneFX-2step', currency: 'USD', mt5_account_number: 53238766 }
  await page.route('**/api/checklist?*', (route) => route.fulfill({ json: {
    connector_url: PINNED_CONNECTOR, reading: { state: 'present', snapshot: { ...SNAPSHOT, account: terminalAccount, orders: [], positions: [] } },
    bound, asked: bound, recorder: { state: 'never', seen_unix: null }, instruments: [], auto: { confirmed: [], questions: [], refused: [] }, proving_minor: 100,
  } }))

  await page.goto(`/#/terminal?account=${ACCOUNT.id}&row=instruments`)
  const checklist = page.getByRole('region', { name: 'Is everything connected?' })
  const row = checklist.locator('[data-check="instrument:"]')
  await expect(row).toBeFocused()
  await expect(row.locator('[data-check-row="instrument:"]')).toHaveText(
    '⚠ Symbol Waiting for the first trade — The first closed trade confirms it by itself — nothing to do. It needs a closed trade with at least 1.00 USD profit or loss.',
  )
  await expect(checklist.locator('[data-check-row="account"]')).toHaveText('✓ Account 53238766 · Alpari-MT5-Demo · USD — «Alpari-25K-FeneFX-2step»')
})

/**
 * **A confirmation on this page reaches the day view with no reload** (UX-7 item 4, D-845; owner, 2026-10-30: two
 * reloads were needed). He confirms the instrument here and goes back to his day; a tick later the guard has measured
 * the broker's clock — its status says so on its next poll — and «ساعت بروکر … سنجیده نشده» goes, with no reload.
 * The context row's answer changes only when the guard's does, so only the write bus can take its line away.
 * Red-proof, against this file alone: `useGuardChanges` taken out of `DayGuardScope` — the context's line stayed.
 */
test('confirm an instrument here, go back to the day: the clock line goes by itself, no reload (UX-7 item 4)', async ({ page }) => {
  test.setTimeout(60_000)
  await openADay(page, 'Clock measured')
  const dayHash = await page.evaluate(() => window.location.hash)
  const accountId = /accounts\/([^/?]+)/.exec(dayHash)?.[1] ?? ''
  await page.evaluate(() => { (window as unknown as { notReloaded: boolean }).notReloaded = true })

  let confirmed = false
  let confirmedAt = 0
  let measured = false
  await page.route('**/api/live/accounts/*/alerts*', async (route) => {
    // A tick after the confirmation the clock is measured: the reads on his way back still say «clock», the next poll not.
    if (confirmed && Date.now() - confirmedAt > 3_000) measured = true
    const day = new URL(route.request().url()).searchParams.get('day') ?? ''
    const guard = measured
      ? { state: 'watching', account_id: accountId, login: 53_196_379, at: `${day}T12:30:00+03:30`, broker_day: day, trades: null, unavailable: [], unpriced: [], scale_differs: [], no_recorder: [], budget: null, sizing: null, prop: null, day_pnl_minor: 0, balance_at_day_start_minor: 1_000_000, reader: 'answering', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false } }
      : { state: 'clock' }
    await route.fulfill({ json: { alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard } })
  })
  await page.route('**/api/day-context/accounts/*/**', async (route) => {
    const real = await route.fetch()
    const view = (await real.json()) as { rows: unknown[]; refused: string | null }
    // As the server answers a bound account whose clock is not measured — and, once it is, as it answers then.
    await route.fulfill({ json: { ...view, refused: measured ? null : 'NO_CLOCK' } })
  })
  await page.reload()
  await page.evaluate(() => { (window as unknown as { notReloaded: boolean }).notReloaded = true })
  const noClock = page.locator('[data-context-no-clock]')
  // GUARD-BOX-1 (D-1141): the strip says the unmeasured clock in the faint line's two words, «Waiting» — the sentence is
  // the guard's now's — and «Watching» once it is measured.
  const stripClock = page.locator('[data-strip-row="guard"] [data-guard-word="waiting"]')
  await expect(noClock).toBeVisible()
  await expect(stripClock).toBeVisible()

  // On «متاتریدر», the confirm — a write, announced on the bus.
  await serve(page, { state: 'absent', reason: 'connector' })
  await serveInstruments(page, instrumentAnswer({ reading: { state: 'present', spec: {} }, comparison: AGREEING_COMPARISON }))
  await page.route('**/api/terminal/instruments/XAUUSD/confirm', (route) => {
    confirmed = true
    confirmedAt = Date.now()
    return route.fulfill({ json: { ...JOURNAL_ROW, value_source: 'MT5' } })
  })
  await page.evaluate(() => { window.location.hash = '#/terminal' })
  await page.getByRole('region', { name: 'Instrument specification — XAUUSD' }).getByRole('button', { name: 'Confirm from MetaTrader' }).click()
  await expect.poll(() => confirmed).toBe(true)

  // Back to his day by the hash — no reload — and the line goes once the guard has measured the clock.
  await page.evaluate((hash) => { window.location.hash = hash }, dayHash)
  await expect(noClock).toBeVisible()
  await expect(noClock).toHaveCount(0, { timeout: 20_000 })
  await expect(stripClock).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { notReloaded?: boolean }).notReloaded)).toBe(true)
})
