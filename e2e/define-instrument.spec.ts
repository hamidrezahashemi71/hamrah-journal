import { expect, test, type Page, type Route, type TestInfo } from '@playwright/test'

import SYNC_EN from '../client/features/day-sync/locale/en.ts'
import { DEALS } from '../server/test-support/deals-snapshot.ts'
import { SNAPSHOT } from '../server/test-support/terminal-snapshot.ts'
import { daySyncFingerprint } from '../server/domain/day-sync-fingerprint.ts'
import type { DaySyncAnswer } from '../server/http/day-sync.ts'
import type { DefinitionAnswer } from '../server/http/instrument-define.ts'
import { occurredAtFor } from '../shared/broker-clock.ts'
import { proposeDaySync } from '../shared/day-sync/propose.ts'
import type { Card } from '../shared/schemas/card.ts'
import type { DealsSnapshot } from '../shared/schemas/deal.ts'
import type { BrokerSpec } from '../shared/schemas/instrument-spec.ts'
import type { Instrument } from '../shared/schemas/instrument.ts'
import { localDay } from '../shared/time.ts'
import { openDayOf } from './account-api.ts'
import { toastOf } from './helpers.ts'

/**
 * **A symbol is defined for one account, from its own terminal, once** (INSTR-1, migration 0027).
 *
 * The case the session exists for: FeneFX-96938 quotes XAUUSD to three decimals where Alpari quotes two, and a card
 * stores no scale — so a new account defines nothing until its own terminal has described the symbol and he has
 * confirmed what would be stored.
 *
 * **What is stubbed and what is real, said plainly.** The run's server has no connector (D-241), so the terminal's
 * routes are answered in the browser, as `day-sync.spec.ts` and `terminal.spec.ts` do: the sync's preview is the
 * **real engine's** (`proposeDaySync`) over the definitions the stub holds — none, then the one just defined — and
 * the definition's preview is the answer the route gives for this reading. That the route re-reads the terminal,
 * re-judges and writes once is `instrument-define.integration.test.ts`'s. What this proves is the screen: the offer,
 * the figures, the one request, the re-read. (Every account this run creates also holds the two pre-0027 rows in the
 * real journal — `seed-definitions.ts` — which is why "an account with no definition" is the stub's to say here.)
 *
 * Red-proofs, each against this file alone: the offer dropped from the sync's refused rows; the preview's largest
 * lot taken from its smallest; the confirm not re-reading the sync's preview; the symbol box not upper-casing — each
 * turned a test below red.
 */

const MEASURED_OFFSET_MINUTES = 180
const DAY = localDay(new Date(Date.parse(occurredAtFor(DEALS.deals[0]?.broker_time_unix ?? 0, MEASURED_OFFSET_MINUTES))))

/** A login of this spec's own, per project and worker — the column is unique across the journal (D-244). */
const PROJECT_SLOT: Readonly<Record<string, number>> = { e2e: 0, 'e2e-rtl': 1 }
let sequence = 0
function loginFor(info: TestInfo): number {
  return 71_000_000 + (PROJECT_SLOT[info.project.name] ?? 0) * 1_000_000 + info.workerIndex * 10_000 + (sequence += 1)
}

/** His gold deals of 2026-10-06 as a three-decimal broker would report them: every price at scale 1000. */
const GOLD_AT_THREE_DECIMALS: DealsSnapshot = {
  ...DEALS,
  account: { ...DEALS.account, company: 'FeneFX', server: 'FeneFX-Server' },
  deals: DEALS.deals.filter((deal) => deal.symbol === 'XAUUSD').map((deal) => ({ ...deal, price_scale: 1000, price_scaled: deal.price_scaled * 10 })),
  orders: DEALS.orders.map((order) => ({ ...order, price_scale: 1000, entry_scaled: order.entry_scaled === null ? null : order.entry_scaled * 10 })),
}

const specOf = (login: number, more: Partial<BrokerSpec> = {}): BrokerSpec => ({
  symbol: 'XAUUSD', price_scale: 1000, value_per_unit_minor: 10_000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, max_lot: 5000,
  currency_profit: 'USD', account_currency: 'USD', account_login: login, server: 'FeneFX-Server', tick_value_symmetric: true, ...more,
})
const FIGURES = { price_scale: 1000, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }

/** The row the route writes for that reading: the terminal agreed with itself, so its own description vouches for it. */
const definedRow = (accountId: string, login: number): Instrument => ({
  account_id: accountId, symbol: 'XAUUSD', ...FIGURES, value_source: 'MT5', confirmed_login: login,
  fill_login: null, fill_ticket: null, fill_open_price_scaled: null, fill_close_price_scaled: null, fill_volume_lots_hundredths: null, fill_profit_minor: null,
  spec_server: 'FeneFX-Server', spec_login: login, spec_contract_value_per_unit_minor: 10_000, spec_tick_value_per_unit_minor: 10_000,
  max_lot: 5000, spec_read_at: '2026-10-12T10:00:00+03:30', risk_per_trade_bp: null, day_loss_max_bp: null,
  created_at: '2026-10-12T10:00:00+03:30', updated_at: '2026-10-12T10:00:00+03:30',
})

async function accountBoundTo(page: Page, login: number, name: string): Promise<string> {
  const response = await page.request.post('/api/accounts', {
    data: { name, account_type: 'PROP', broker: 'FeneFX', currency: 'USD', opened_on: DAY, initial_balance_minor: 10_000_000, risk_pct_max_bp: null, rr_min_hundredths: null, mt5_account_number: login },
  })
  expect(response.ok(), await response.text()).toBe(true)
  return ((await response.json()) as { id: string }).id
}

/**
 * The definition's two routes. `preview` is what the terminal says now; the POST writes when it may — recording that
 * it was asked — and from then on the account holds the row, as the real route's answer would say.
 */
async function serveDefinition(page: Page, account: { id: string; name: string }, preview: (standing: Instrument | null) => DefinitionAnswer, row: Instrument) {
  const state: { defined: Instrument | null; reads: number; posts: number } = { defined: null, reads: 0, posts: 0 }
  await page.route('**/api/terminal/definitions/XAUUSD', async (route: Route) => {
    if (route.request().method() === 'GET') {
      state.reads += 1
      await route.fulfill({ json: preview(state.defined) })
      return
    }
    state.posts += 1
    const judged = preview(state.defined)
    if (judged.standing !== null || judged.definition === null || judged.definition.state === 'refused') {
      await route.fulfill({ status: 409, json: { error: 'refused', answer: judged } })
      return
    }
    state.defined = { ...row, account_id: account.id }
    await route.fulfill({ status: 201, json: state.defined })
  })
  return state
}

const answerOf = (account: { id: string; name: string }, login: number, more: Partial<DefinitionAnswer> = {}) => (standing: Instrument | null): DefinitionAnswer => ({
  connector_url: 'http://127.0.0.1:9', symbol: 'XAUUSD', account, reading: { state: 'present', spec: specOf(login) },
  standing, definition: standing === null ? { state: 'from-terminal', figures: FIGURES } : null, ...(standing === null ? more : {}),
})

/** The day sync's preview from the real engine, over whatever the account defines at that moment. */
async function serveSync(page: Page, accountId: string, login: number, definitions: () => Instrument[]) {
  const snapshot = { ...GOLD_AT_THREE_DECIMALS, account: { ...GOLD_AT_THREE_DECIMALS.account, number: login } }
  let reads = 0
  await page.route('**/api/terminal/day-sync*', async (route: Route) => {
    reads += 1
    const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${DAY}`)).json()) as { cards: Card[] }
    const proposal = proposeDaySync({
      day: DAY, snapshot, instruments: definitions(), binding: 'matching', ticketed: [], dayCards: day.cards, deletedTicketed: [], openPlans: [],
      closedPlanIds: [], executorTickets: [], clockHistory: [], balanceFacts: null, stopReads: null,
    })
    const answer: DaySyncAnswer = { connector_url: 'http://127.0.0.1:9', reading: { state: 'present', account: { number: login, company: snapshot.account.company } }, proposal, fingerprint: daySyncFingerprint(proposal) }
    await route.fulfill({ json: answer })
  })
  return { reads: () => reads }
}

const panelOf = (page: Page) => page.getByRole('region', { name: SYNC_EN.title })
const factsOf = async (scope: ReturnType<Page['locator']>): Promise<Record<string, string>> =>
  Object.fromEntries(await scope.locator('[data-define-fact]').evaluateAll((rows) => rows.map((row) => [row.getAttribute('data-define-fact') ?? '', row.querySelector('dd')?.textContent ?? ''])))

test('a deal of a symbol the account does not define offers to define it; the preview shows the terminal’s own three decimals; one confirm writes it and the sync continues', async ({ page }, info) => {
  const login = loginFor(info)
  const account = { id: await accountBoundTo(page, login, 'FeneFX 100k'), name: 'FeneFX 100k' }
  const definition = await serveDefinition(page, account, answerOf(account, login), definedRow(account.id, login))
  const sync = await serveSync(page, account.id, login, () => (definition.defined === null ? [] : [definition.defined]))
  await openDayOf(page, account.id, DAY)

  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)
  // Nothing of it can be written: the account defines no XAUUSD, and each refused row says exactly that.
  await expect(panel.locator('[data-sync-row]')).toHaveCount(0)
  const refused = panel.locator('[data-sync-refused]')
  await expect(refused.first()).toHaveText('This account does not define XAUUSD, so its prices cannot be read and it is not synced.')
  expect(await refused.count()).toBeGreaterThan(1)

  // Offered once for the symbol, however many of its deals were refused — and nothing is read until he asks.
  const offer = panel.locator('[data-sync-define]')
  await expect(offer).toHaveCount(1)
  await expect(offer).toHaveText('Define XAUUSD for this account from MetaTrader')
  expect(definition.reads).toBe(0)
  await offer.click()

  const question = panel.locator('[data-define="XAUUSD"]')
  await expect(question).toHaveAttribute('data-define-state', 'offer')
  await expect(question).toContainText('Define XAUUSD for “FeneFX 100k” with these figures? A definition is written once and is not changed afterwards.')
  expect(await factsOf(question)).toEqual({
    price_scale: '3 (scale 1000)',
    value: '100.00 USD — tick value and contract size agree',
    lot_step: '0.01',
    min_lot: '0.01',
    max_lot: '50.00',
    broker: `FeneFX-Server · account ${String(login)}`,
  })
  // Shown, not written: the preview is a read.
  expect(definition.posts).toBe(0)

  const before = sync.reads()
  await question.getByRole('button', { name: 'Define this symbol' }).click()
  await expect(panel.getByRole('status').filter({ hasText: 'XAUUSD is now defined for this account.' })).toBeVisible()
  expect(definition.posts).toBe(1)
  // The preview was read again, against the definition just written: his deals are rows now, priced at three decimals.
  await expect.poll(() => sync.reads()).toBeGreaterThan(before)
  await expect(panel.locator('[data-sync-define]')).toHaveCount(0)
  await expect(panel.locator('[data-sync-refused]')).toHaveCount(0)
  await expect(panel.locator('[data-sync-row="DEAL:341997839"]')).toContainText('4146.740')
})

test('"Not now" writes nothing and the offer stays; a terminal that contradicts itself is refused with both numbers', async ({ page }, info) => {
  const login = loginFor(info)
  const account = { id: await accountBoundTo(page, login, 'FeneFX refused'), name: 'FeneFX refused' }
  let contradicts = false
  // Alpari's own contradiction (D-259): the tick pair derives 10.00 a unit where the contract size derives 100.00.
  const refusedAnswer = answerOf(account, login, { definition: { state: 'refused', refusals: [{ reason: 'needs-a-closed-deal', fromTickValue: 1000, fromContractSize: 10_000 }] } })
  const definition = await serveDefinition(page, account, (standing) => (contradicts ? refusedAnswer(standing) : answerOf(account, login)(standing)), definedRow(account.id, login))
  await serveSync(page, account.id, login, () => [])
  await openDayOf(page, account.id, DAY)
  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)

  await panel.locator('[data-sync-define="XAUUSD"]').click()
  await panel.locator('[data-define="XAUUSD"]').getByRole('button', { name: 'Not now' }).click()
  await expect(panel.locator('[data-define]')).toHaveCount(0)
  await expect(panel.locator('[data-sync-define="XAUUSD"]')).toBeVisible()
  expect(definition.posts).toBe(0)

  contradicts = true
  await panel.locator('[data-sync-define="XAUUSD"]').click()
  const question = panel.locator('[data-define="XAUUSD"]')
  await expect(question).toHaveAttribute('data-define-state', 'refused')
  await expect(question.locator('[data-define-refusal="needs-a-closed-deal"]')).toHaveText(
    'MetaTrader contradicts itself: its tick value works out to 10.00 USD and its contract size to 100.00 USD. Only a closed trade of this symbol on this account with at least 1.00 USD profit or loss shows which is right — the first one confirms it by itself; nothing to do. Nothing is stored until then.',
  )
  // A refusal offers nothing to confirm.
  await expect(question.getByRole('button', { name: 'Define this symbol' })).toHaveCount(0)
  expect(definition.posts).toBe(0)
})

test('when the terminal’s two figures differ, the preview shows both and the closed deal that chose between them', async ({ page }, info) => {
  const login = loginFor(info)
  const account = { id: await accountBoundTo(page, login, 'FeneFX proved'), name: 'FeneFX proved' }
  const fill = { login, ticket: 'POSITION:385735537' as const, open_price_scaled: 4_146_740, close_price_scaled: 4_152_000, volume_lots_hundredths: 1, profit_minor: 526 }
  const proved = (standing: Instrument | null): DefinitionAnswer => ({
    ...answerOf(account, login)(standing),
    reading: { state: 'present', spec: specOf(login, { value_per_unit_minor: 1000 }) },
    definition: { state: 'proved-by-deal', figures: FIGURES, fill, rejected: 1000 },
  })
  await serveDefinition(page, account, proved, definedRow(account.id, login))
  await serveSync(page, account.id, login, () => [])
  await openDayOf(page, account.id, DAY)
  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)
  await panel.locator('[data-sync-define="XAUUSD"]').click()

  const question = panel.locator('[data-define="XAUUSD"]')
  expect(await factsOf(question)).toMatchObject({ value: '100.00 USD', from_tick: '10.00 USD', from_contract: '100.00 USD' })
  await expect(question.locator('[data-define-proved="contract-size"]')).toHaveText('Position 385735537 paid exactly what the contract size predicts, so 100.00 USD is stored.')
})

/**
 * The MetaTrader page: whose definitions it lists, and a symbol defined before the first trade — the sizing panel and
 * the card form cannot price a symbol the account does not define, and the sync only asks once a deal exists.
 */
test('the MetaTrader page names the account whose definitions it shows, and defines a typed symbol before the first trade', async ({ page }, info) => {
  const login = loginFor(info)
  const account = { id: 'answered-in-the-browser', name: 'FeneFX 100k' }
  const definition = await serveDefinition(page, account, answerOf(account, login), definedRow(account.id, login))
  let listed = 0
  await page.route('**/api/terminal', (route: Route) => route.fulfill({ json: { connector_url: 'http://127.0.0.1:9', reading: { state: 'present', snapshot: { ...SNAPSHOT, orders: [], positions: [] } } } }))
  await page.route('**/api/terminal/instruments', async (route: Route) => {
    listed += 1
    const rows = definition.defined === null ? [] : [{ instrument: definition.defined, reading: { state: 'present', spec: specOf(login) }, comparison: null, cards_priced_by_it: 0 }]
    await route.fulfill({ json: { connector_url: 'http://127.0.0.1:9', account, instruments: rows } })
  })
  await page.goto('/#/terminal')

  const region = page.getByRole('region', { name: 'Symbol definitions' })
  await expect(region).toContainText('Definitions of “FeneFX 100k”, the journal account this terminal is logged in to.')
  await expect(region.getByRole('status')).toHaveText('This account defines no symbol yet. Define one here before the first trade: the sizing panel and the card form need it.')

  // Typed in any case, held in capitals, and left to right in either direction of the page.
  const box = region.getByLabel('Symbol')
  await expect(box).toHaveAttribute('dir', 'ltr')
  await box.fill('gold!')
  await region.getByRole('button', { name: 'Read from MetaTrader' }).click()
  await expect(region.getByText('A symbol is 3 to 12 capital letters and digits, as MetaTrader shows it.')).toBeVisible()
  expect(definition.reads).toBe(0)
  await box.fill('xauusd')
  await expect(box).toHaveValue('XAUUSD')
  await region.getByRole('button', { name: 'Read from MetaTrader' }).click()

  const question = region.locator('[data-define="XAUUSD"]')
  expect(await factsOf(question)).toMatchObject({ price_scale: '3 (scale 1000)', max_lot: '50.00' })
  const before = listed
  await question.getByRole('button', { name: 'Define this symbol' }).click()
  await expect(toastOf(page, 'define-instrument')).toHaveCount(1)
  await expect(toastOf(page, 'define-instrument')).toContainText('XAUUSD is now defined for this account.')
  expect(definition.posts).toBe(1)
  // The page re-read its list: the definition now has its own specification region, and the box is empty again.
  await expect.poll(() => listed).toBeGreaterThan(before)
  await expect(page.getByRole('region', { name: 'Instrument specification — XAUUSD' })).toBeVisible()
  await expect(box).toHaveValue('')

  // Asked again, the account's own row stands: a definition is written once.
  await box.fill('XAUUSD')
  await region.getByRole('button', { name: 'Read from MetaTrader' }).click()
  await expect(region.locator('[data-define-state="standing"]')).toContainText('“FeneFX 100k” already defines XAUUSD, and a definition is not replaced. Nothing was changed.')
})

test('a terminal on a login linked to no journal account shows no definitions, and says what to do', async ({ page }) => {
  await page.route('**/api/terminal', (route: Route) => route.fulfill({ json: { connector_url: 'http://127.0.0.1:9', reading: { state: 'present', snapshot: { ...SNAPSHOT, orders: [], positions: [] } } } }))
  await page.route('**/api/terminal/instruments', (route: Route) => route.fulfill({ json: { connector_url: 'http://127.0.0.1:9', account: null, instruments: [] } }))
  await page.goto('/#/terminal')

  const region = page.getByRole('region', { name: 'Symbol definitions' })
  await expect(region.getByRole('status')).toHaveText(
    'This terminal’s login is linked to no journal account, so there are no definitions to show. Link it from that account’s day sync, then read again.',
  )
  await expect(region.getByLabel('Symbol')).toHaveCount(0)
})
