import { expect, test, type Page, type Route, type TestInfo } from '@playwright/test'

import SYNC_EN from '../client/features/day-sync/locale/en.ts'
import { DEALS } from '../server/test-support/deals-snapshot.ts'
import { daySyncFingerprint } from '../server/domain/day-sync-fingerprint.ts'
import type { DaySyncAnswer } from '../server/http/day-sync.ts'
import { occurredAtFor } from '../shared/broker-clock.ts'
import { proposeDaySync } from '../shared/day-sync/propose.ts'
import type { SyncRow } from '../shared/day-sync/proposal.ts'
import type { Account } from '../shared/schemas/account.ts'
import type { Card } from '../shared/schemas/card.ts'
import type { DealsSnapshot } from '../shared/schemas/deal.ts'
import type { Instrument } from '../shared/schemas/instrument.ts'
import { bindingOf } from '../shared/terminal-fill.ts'
import { localDay } from '../shared/time.ts'
import { openDayOf } from './account-api.ts'
import { readForm } from './form-cases.ts'
import { withoutSyncOnly } from './journal-api.ts'
import { screenVsRow } from './screen-vs-row.ts'

/**
 * **"Sync this day with MetaTrader"** (day 23A-2) — his own 2026-10-06, as the preview shows it and as one
 * confirm writes it.
 *
 * **What is stubbed and what is real, said plainly.** The run's server points at a connector that is never
 * there (D-241), and port 9 is every shard's, so no stand-in connector can listen on it. The two calls are
 * stubbed in the browser instead: the preview is the **real engine's** answer (`proposeDaySync`) with the
 * **real** fingerprint, and the confirm's request — the fingerprint and the ticked tickets — is asserted, then
 * written through the app's own create route exactly as the server's apply builds each card. That the apply
 * re-reads, refuses a stale fingerprint, and writes in one transaction is `day-sync.integration.test.ts`'s,
 * against the real route. What this proves is the screen: the rows, the ticks, the request, the reload.
 */

const MEASURED_OFFSET_MINUTES = 180
/** The tab his 10-06 deals fall on, in this machine's zone — derived, never written as a date. */
const DAY = localDay(new Date(Date.parse(occurredAtFor(DEALS.deals[0]?.broker_time_unix ?? 0, MEASURED_OFFSET_MINUTES))))

const PROJECT_SLOT: Readonly<Record<string, number>> = { e2e: 0, 'e2e-rtl': 1 }
let sequence = 0
function loginFor(info: TestInfo): number {
  const slot = PROJECT_SLOT[info.project.name]
  expect(slot, `${info.project.name} needs a slot above`).toBeDefined()
  /**
   * `workerIndex`, not `parallelIndex`: after a failed test Playwright starts a fresh worker in the same slot, this
   * module's `sequence` starts again at 1, and the next account would ask for a login an earlier one already holds
   * — refused by D-244, so one failure used to fail every later test in the file (found red-proofing 23B-1).
   */
  return 61_000_000 + (slot ?? 0) * 1_000_000 + info.workerIndex * 10_000 + (sequence += 1)
}

async function accountBoundTo(page: Page, mt5_account_number: number | null, name = `Sync ${String(mt5_account_number)}`): Promise<string> {
  const response = await page.request.post('/api/accounts', {
    data: {
      name, account_type: 'PROP', broker: 'FTMO', currency: 'USD', opened_on: DAY,
      initial_balance_minor: 1_000_000, risk_pct_max_bp: null, rr_min_hundredths: null, mt5_account_number,
    },
  })
  expect(response.ok(), await response.text()).toBe(true)
  return ((await response.json()) as { id: string }).id
}

/**
 * Serves the preview from the real engine, and records what the confirm sends. `held` is what the journal
 * already holds — set by the test after a write, the way the route would read it from the store.
 */
async function serve(page: Page, accountId: string, login: number, read: DealsSnapshot = DEALS) {
  const instruments = (await (await page.request.get(`/api/accounts/${accountId}/instruments`)).json()) as Instrument[]
  const snapshot = { ...read, account: { ...read.account, number: login } }
  const sent: { fingerprint: string; ticked: string[]; linked: string[]; with_plan: string[]; not_adds?: string[] }[] = []

  const answer = async (): Promise<DaySyncAnswer> => {
    const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${DAY}`)).json()) as { cards: Card[] }
    const deleted = (await (await page.request.get(`/api/accounts/${accountId}/days/${DAY}/deleted`)).json()) as Card[]
    const openPlans = (await (await page.request.get(`/api/accounts/${accountId}/open-plans`)).json()) as Card[]
    /** The binding as the route judges it: the account as the server holds it now, against the login that was read. */
    const account = (await (await page.request.get(`/api/accounts/${accountId}`)).json()) as Account
    const proposal = proposeDaySync({
      day: DAY, snapshot, instruments, binding: bindingOf(account.mt5_account_number, login),
      ticketed: day.cards.filter((card) => card.mt5_ticket !== null), dayCards: day.cards,
      deletedTicketed: deleted.filter((card) => card.mt5_ticket !== null), openPlans, closedPlanIds: [], executorTickets: [], clockHistory: [], balanceFacts: null, stopReads: null,
    })
    return { connector_url: 'http://127.0.0.1:9', reading: { state: 'present', account: { number: login, company: snapshot.account.company } }, proposal, fingerprint: daySyncFingerprint(proposal) }
  }

  await page.route('**/api/terminal/day-sync*', async (route: Route) => {
    const request = route.request()
    if (request.method() === 'GET') {
      await route.fulfill({ json: await answer() })
      return
    }
    const body = request.postDataJSON() as { fingerprint: string; ticked: string[]; linked: string[]; with_plan: string[]; not_adds?: string[] }
    sent.push(body)
    const now = await answer()
    if (now.fingerprint !== body.fingerprint || now.proposal?.ok !== true) {
      await route.fulfill({ status: 409, json: { error: 'changed', answer: now } })
      return
    }
    const rows = now.proposal.rows.filter((row: SyncRow) => body.ticked.includes(row.ticket))
    const written: Card[] = []
    for (const row of rows) {
      // The stand-in writes through the form's own create, which rightly refuses what only the sync writes (0023, 0024).
      const columns = withoutSyncOnly(row.columns)
      const response = await page.request.post('/api/cards', { data: { ...columns, account_id: accountId, day: DAY, kind: row.kind } })
      expect(response.ok(), await response.text()).toBe(true)
      written.push((await response.json()) as Card)
    }
    await route.fulfill({ status: 201, json: { written } })
  })
  return { sent }
}

const panelOf = (page: Page) => page.getByRole('region', { name: SYNC_EN.title })

/**
 * **His 2026-10-06, one confirm** — three openings and, since 23B-1d, his two closes as `#result` rows. The result
 * card shows what its closing deal said (D-331's expiry, met), its edit form is held against its row by the display
 * guard, and the balance — on the day and on `#/accounts` — is the broker's own arithmetic over the four deals written.
 */
test('the preview lists his openings and closes, and one confirm writes the ticked ones', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, login)
  const { sent } = await serve(page, accountId, login)
  await openDayOf(page, accountId, DAY)

  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)

  /**
   * Every deal row ticked by default; his three cancelled orders are plan rows left unticked, each saying how its order
   * ended (23B-5, spec §3's last row) — written only if he asks.
   */
  const rows = panel.locator('[data-sync-row]')
  await expect(rows).toHaveCount(8)
  await expect(panel.locator('[data-sync-ended="CANCELED"]')).toHaveCount(3)
  await expect(panel.locator('[data-sync-row^="ORDER:"]').getByRole('checkbox', { checked: true })).toHaveCount(0)
  await expect(panel.locator('[data-sync-row="DEAL:341997839"]')).toContainText('-0.07 USD')
  /** A close: its own net (5.26 − 0.07), and the trade it settles. */
  const close = panel.locator('[data-sync-row="DEAL:342001982"]')
  await expect(close.locator('[data-sync-net]')).toHaveText('net 5.19 USD')
  await expect(close).toContainText(SYNC_EN.fromTrade)
  await expect(panel.getByRole('button', { name: SYNC_EN.write(5) })).toBeVisible()

  /** He takes one away; the button counts what will be written. */
  await panel.locator('[data-sync-row="DEAL:342046468"]').getByRole('checkbox').uncheck()
  await panel.getByRole('button', { name: SYNC_EN.write(4) }).click()

  await expect(panel).toContainText(SYNC_EN.written(4))
  expect(sent.map((body) => body.ticked)).toEqual([['DEAL:341997839', 'DEAL:342074340', 'DEAL:342001982', 'DEAL:342133428']])
  expect(sent[0]?.fingerprint).toMatch(/^[0-9a-f]{64}$/)

  /** The day re-read without "Read again": all four are on it, with the broker's figures. */
  const cards = page.locator('ol > li')
  await expect(cards).toHaveCount(4)
  await page.getByRole('button', { name: 'Unfold all' }).click()
  await expect(cards.first()).toContainText('broker 11:35:33')
  await expect(cards.first()).toContainText('-0.07 USD')
  const result = cards.filter({ hasText: 'broker 11:42:25' })
  await expect(result).toContainText('#result')
  await expect(result).toContainText('Commission')
  await expect(result).toContainText('-0.07 USD')
  await expect(result).toContainText('Swap')

  /** And the preview, re-read, proposes only what is left — the deal he unticked, and the three cancelled orders' plans. */
  await expect(panel.locator('[data-sync-row^="DEAL:"]')).toHaveCount(1)
  await expect(rows).toHaveCount(4)
  await expect(panel).toContainText(SYNC_EN.synced(4))

  /** −0.07 −1.13 at entry; +5.26 −0.07 and −188.25 −1.12 at the exits: 10,000.00 → 9,814.62. */
  await expect(page.getByText('9,814.62').first()).toBeVisible()

  /**
   * The result's form shows the three figures, and saving it unchanged agrees with its row, column by column. The panel
   * is closed first, as he would: since 23B-5 its three cancelled-order rows make it tall enough, in the sticky day
   * controls, to cover the card (noted for UX-1).
   */
  await panel.getByRole('button', { name: SYNC_EN.close }).click()
  await result.getByRole('button', { name: 'Edit' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('2026-10-06 11:42:25')
  const screen = await readForm(page)
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog).toBeHidden()
  const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${DAY}`)).json()) as { cards: Card[] }
  const saved = day.cards.find((card) => card.mt5_ticket === 'DEAL:342001982')
  expect(saved?.commission_minor).toBe(-7)
  const instruments = (await (await page.request.get(`/api/accounts/${accountId}/instruments`)).json()) as Instrument[]
  expect(screenVsRow(screen, saved as Card, instruments), 'what the result form showed, against its row').toEqual([])

  /** `#/accounts`: the balance now, and the starting balance under it (23B-1d). */
  await page.goto('/#/accounts')
  const balance = page.locator('li:has([data-account-balance])').filter({ hasText: `Sync ${String(login)}` })
  await expect(balance.locator('[data-account-balance]')).toContainText('9,814.62')
  await expect(balance.locator('[data-account-starting]')).toContainText('10,000.00')
})

test('a confirm against a preview that changed shows the new preview instead of writing', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, login)
  await serve(page, accountId, login)
  await openDayOf(page, accountId, DAY)

  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)
  await expect(panel.locator('[data-sync-row^="DEAL:"]')).toHaveCount(5) // his deals; the cancelled orders are rows too (23B-5)

  /** Between his preview and his confirm, the gold opening is recorded some other way. */
  const gold = DEALS.deals[0]
  const response = await page.request.post('/api/cards', {
    data: {
      account_id: accountId, day: DAY, kind: 'TRADE', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: gold?.price_scaled,
      volume_lots_hundredths: 1, mt5_ticket: 'DEAL:341997839', commission_minor: -7, swap_minor: 0, mt5_broker_time: '2026-10-06T11:35:33',
    },
  })
  expect(response.ok(), await response.text()).toBe(true)

  await panel.getByRole('button', { name: SYNC_EN.write(5) }).click()
  await expect(panel).toContainText(SYNC_EN.changed)
  await expect(panel.locator('[data-sync-row^="DEAL:"]')).toHaveCount(4)
  /** Nothing was written by the stale confirm: the journal holds only the card recorded in between. */
  const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${DAY}`)).json()) as { cards: Card[] }
  expect(day.cards.map((card) => card.mt5_ticket)).toEqual(['DEAL:341997839'])
})

/**
 * **What a row says, to the second** (D-325): two of his deals on 10-06 were six seconds apart and read as one
 * "14:06". Every row now shows his time and the broker's, both with seconds, and the ticket's bare number.
 */
test('every row shows his time and the broker’s to the second, and the bare ticket', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, login)
  await serve(page, accountId, login)
  await openDayOf(page, accountId, DAY)

  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)
  const gold = panel.locator('[data-sync-row="DEAL:341997839"]')
  const gold_at = occurredAtFor(DEALS.deals[0]?.broker_time_unix ?? 0, MEASURED_OFFSET_MINUTES).slice(11, 19)
  await expect(gold).toContainText(gold_at)
  await expect(gold).toContainText('broker 11:35:33')
  await expect(gold).toContainText('341997839')
  await expect(panel.locator('[data-sync-row^="DEAL:"]')).toHaveCount(5) // his deals; the cancelled orders are rows too (23B-5)
  await expect(panel).not.toContainText('DEAL:')
})

/** The owner's ruling, 2026-10-08: a deal whose card he deleted is offered again, unticked, saying so (D-324). */
test('a deal whose #trade he deleted comes back unticked, with a line saying he deleted it', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, login)
  const { sent } = await serve(page, accountId, login)
  await openDayOf(page, accountId, DAY)

  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)
  await expect(panel.locator('[data-sync-row^="DEAL:"]')).toHaveCount(5) // his deals; the cancelled orders are rows too (23B-5)
  await panel.locator('[data-sync-row="DEAL:342046468"]').getByRole('checkbox').uncheck()
  /** Unticking the 0.15-lot trade unticks its close with it: they travel together (23B-1d). */
  await panel.locator('[data-sync-row="DEAL:342074340"]').getByRole('checkbox').uncheck()
  await expect(panel.locator('[data-sync-row="DEAL:342133428"]').getByRole('checkbox')).not.toBeChecked()
  await panel.getByRole('button', { name: SYNC_EN.write(2) }).click()
  await expect(panel).toContainText(SYNC_EN.written(2))

  const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${DAY}`)).json()) as { cards: Card[] }
  const synced = day.cards.find((card) => card.mt5_ticket === 'DEAL:341997839')
  expect((await page.request.delete(`/api/cards/${synced?.id ?? ''}`)).ok()).toBe(true)
  await panel.getByRole('button', { name: SYNC_EN.refresh }).click()

  const gold = panel.locator('[data-sync-row="DEAL:341997839"]')
  await expect(gold.getByRole('checkbox')).not.toBeChecked()
  await expect(gold.locator('[data-sync-deleted]')).toContainText('You deleted the #trade that held this')
  await expect(panel.getByRole('button', { name: SYNC_EN.write(3) })).toBeVisible()
  expect(sent).toHaveLength(1)
})

/**
 * His own pair: the 0.15-lot market deal, the `#plan` he typed for it five minutes later and the `#trade` six
 * minutes later (R-a, D-311, D-326).
 */
test('a row beside a #trade he typed starts on Skip, and linking it sends the link, not a second card', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, login)
  const { sent } = await serve(page, accountId, login)
  const big = DEALS.deals.find((deal) => deal.ticket === 'DEAL:342074340')
  for (const [kind, after, entry] of [['PLAN', 287, 416_000], ['TRADE', 347, null]] as const) {
    const typed = await page.request.post('/api/cards', {
      data: {
        account_id: accountId, day: DAY, kind, symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 15, entry_price_scaled: entry,
        occurred_at: occurredAtFor((big?.broker_time_unix ?? 0) + after, MEASURED_OFFSET_MINUTES),
      },
    })
    expect(typed.ok(), await typed.text()).toBe(true)
  }
  await openDayOf(page, accountId, DAY)

  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)
  const row = panel.locator('[data-sync-row="DEAL:342074340"]')
  await expect(row.getByRole('radio', { name: SYNC_EN.choice.skip })).toBeChecked()
  await expect(row).toContainText('Linking fills only what is empty on it: ticket, commission, swap, broker time.')

  /** His plan is offered, unticked — and cannot be ticked while the row itself is skipped. */
  const plan = row.locator('[data-sync-plan-twin]').getByRole('checkbox')
  await expect(row.locator('[data-sync-plan-twin]')).toContainText(/^Taken from your #plan of /)
  await expect(plan).toBeDisabled()

  await row.getByRole('radio', { name: /^Link to your #trade at / }).check()
  await expect(plan).not.toBeChecked()
  await plan.check()
  /** Linking the trade brings back its close, which was skipped only because the trade was (23B-1d). */
  await expect(panel.locator('[data-sync-row="DEAL:342133428"]').getByRole('checkbox')).toBeChecked()
  await panel.getByRole('button', { name: SYNC_EN.confirm(4, 1) }).click()
  await expect(panel).toContainText(SYNC_EN.writtenAndLinked(4, 1))
  expect(sent.map((body) => [body.ticked, body.linked, body.with_plan]))
    .toEqual([[['DEAL:341997839', 'DEAL:342046468', 'DEAL:342001982', 'DEAL:342133428'], ['DEAL:342074340'], ['DEAL:342074340']]])
  /** The re-read after the confirm: the four written are synced; the linked one is left to the server (stubbed here). */
  await expect(panel).toContainText(SYNC_EN.synced(4))
})

/**
 * **The open preview never covers the cards** (UX-1 item 6, D-369, reported 23B-5). His day's eight rows — three of them
 * cancelled orders — used to open *inside* the sticky day bar, so the bar grew to the panel's height and every card
 * scrolled under it. Now the panel is ordinary content below the bar: the bar stays one line, and the day's last card
 * can be scrolled to and is the thing under the pointer — nothing sticky sits on top of it.
 */
test('the open preview sits below the day bar, the bar stays one line, and the last card is reachable', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, login)
  await serve(page, accountId, login)
  for (let index = 0; index < 8; index += 1) {
    const response = await page.request.post('/api/cards', { data: { account_id: accountId, kind: 'NOTE', day: DAY, body: `Card ${String(index + 1)}` } })
    expect(response.ok(), await response.text()).toBe(true)
  }
  await openDayOf(page, accountId, DAY)
  const bar = page.locator('[data-day-controls]')
  const closedHeight = (await bar.boundingBox())?.height ?? 0

  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)
  await expect(panel.locator('[data-sync-ended="CANCELED"]')).toHaveCount(3)
  await expect(bar.locator('[data-day-sync-panel]')).toHaveCount(0)
  expect((await bar.boundingBox())?.height).toBe(closedHeight)

  const last = page.locator('ol > li').filter({ hasText: 'Card 8' })
  await last.scrollIntoViewIfNeeded()
  const box = await last.boundingBox()
  const barBottom = await bar.evaluate((element) => element.getBoundingClientRect().bottom)
  expect(box).not.toBeNull()
  expect(box?.y ?? 0).toBeGreaterThanOrEqual(barBottom)
  const covered = await last.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + Math.min(rect.height / 2, 12))
    return hit === null || !element.contains(hit)
  })
  expect(covered, 'something sticky sits on the last card').toBe(false)
})

/**
 * **A pyramid in the preview** (5L-B2, Addendum B §7): two gold longs, the second opened ten minutes after the first and
 * while it was open. The deals say it is the pyramid's second leg — ticked, as MetaTrader's own answer — and unticking it
 * sends "not an add". That the apply then writes it as the first leg of a pyramid of its own is
 * `day-sync.integration.test.ts`'s, against the real route.
 */
test('an add is offered as the leg the deals say it is, and unticking that sends "not an add"', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, login)
  const [first] = DEALS.deals
  if (first === undefined) throw new Error('fixture')
  const leg = (number: number, minutes: number) => ({
    ...first, ticket: `DEAL:${String(900_000_000 + number)}`, order: 900_000_000 + number, position_id: 900_000_000 + number,
    broker_time_unix: first.broker_time_unix + minutes * 60,
  })
  const { sent } = await serve(page, accountId, login, { ...DEALS, deals: [leg(1, 0), leg(2, 10)], orders: [], opening_orders: [] })
  await openDayOf(page, accountId, DAY)
  await page.getByRole('button', { name: SYNC_EN.open }).click()

  const panel = panelOf(page)
  const add = panel.locator('[data-sync-row="DEAL:900000002"] [data-sync-add]')
  await expect(panel.locator('[data-sync-row="DEAL:900000001"] [data-sync-add]')).toHaveCount(0)
  await expect(add).toHaveText('Leg 2 of the pyramid that began at 11:35:33, broker clock')
  await expect(add.getByRole('checkbox')).toBeChecked()

  // Skipping the row takes the tick with it: "not an add" is said of a card being written.
  const row = panel.locator('[data-sync-row="DEAL:900000002"]').getByRole('checkbox').first()
  await row.uncheck()
  await expect(add.getByRole('checkbox')).toBeDisabled()
  await row.check()

  await add.getByRole('checkbox').uncheck()
  await panel.getByRole('button', { name: SYNC_EN.write(2) }).click()
  await expect(panel).toContainText(SYNC_EN.written(2))
  expect(sent.map((body) => [body.ticked, body.not_adds])).toEqual([[['DEAL:900000001', 'DEAL:900000002'], ['DEAL:900000002']]])
  /** The re-read after the confirm, waited for: both are in the journal now, and nothing is left to offer. */
  await expect(panel).toContainText(SYNC_EN.synced(2))
})

/**
 * **An account linked to no login is asked in the sync panel, linked, and synced — with no fill button anywhere**
 * (SYNC-1; D-442 item 1, D-244). The question was the fill panel's; that panel is gone, and this is the one place left
 * that asks. Asked once, by name, never silently: nothing is offered until he answers, the answer is the account's own
 * `PATCH`, and the preview that follows is the ordinary one. The stub judges the binding from the account as the server
 * holds it, so the rows can only appear if the link was really written.
 */
test('an unbound account is asked in the sync panel, linked there, and synced — with no fill button', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, null, `Unbound ${String(login)}`)
  const { sent } = await serve(page, accountId, login)
  await openDayOf(page, accountId, DAY)
  await expect(page.getByRole('button', { name: /Fill from MetaTrader|پر کردن از متاتریدر/ })).toHaveCount(0)

  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)
  const linkIt = panel.getByRole('button', { name: SYNC_EN.bind.confirm })
  await expect(linkIt).toBeVisible()
  /** Both halves of the question, by name: the journal account, and the broker and login the terminal is on. */
  const question = panel.locator('[data-sync-bind]')
  await expect(question).toContainText(`Unbound ${String(login)}`)
  await expect(question).toContainText(DEALS.account.company)
  await expect(question).toContainText(String(login))
  await expect(panel.locator('[data-sync-row]')).toHaveCount(0)
  const before = (await (await page.request.get(`/api/accounts/${accountId}`)).json()) as Account
  expect(before.mt5_account_number, 'opening the panel linked nothing').toBeNull()

  await linkIt.click()

  /** The sync continues in place: the same panel, now the preview, and one confirm writes it. */
  await expect(panel.locator('[data-sync-row^="DEAL:"]')).toHaveCount(5)
  // With the login, by his ruling (§47): which account it is now linked to.
  await expect(panel).toContainText(`Linked to account ${String(login)}.`)
  const after = (await (await page.request.get(`/api/accounts/${accountId}`)).json()) as Account
  expect(after.mt5_account_number).toBe(login)
  await panel.getByRole('button', { name: SYNC_EN.write(5) }).click()
  await expect(panel).toContainText(SYNC_EN.written(5))
  expect(sent).toHaveLength(1)
  await expect(page.locator('ol > li')).toHaveCount(5)

  /** Asked once: closed and opened again, it is the preview and not the question. */
  await panel.getByRole('button', { name: SYNC_EN.close, exact: true }).click()
  await page.getByRole('button', { name: SYNC_EN.open }).click()
  await expect(panel).toContainText(SYNC_EN.synced(5))
  await expect(linkIt).toHaveCount(0)
})

/**
 * **The three ways the question does not link** (D-244, D-256): "Not now" writes nothing and the question comes back; a
 * login another account already holds is refused in the repository's own sentence, naming that account; and an account
 * linked to a *different* login is not asked at all — it is told both numbers and where to change one.
 */
test('"Not now" links nothing, a login another account holds is refused by name, and another login is named, not asked', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, null, `Open ${String(login)}`)
  await serve(page, accountId, login)
  await openDayOf(page, accountId, DAY)

  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)
  await panel.getByRole('button', { name: SYNC_EN.bind.cancel }).click()
  await expect(panel).toBeHidden()
  expect(((await (await page.request.get(`/api/accounts/${accountId}`)).json()) as Account).mt5_account_number).toBeNull()

  /** Meanwhile the login is taken by another account — the terminal changed logins between two looks (D-256). */
  await accountBoundTo(page, login, `Holder ${String(login)}`)
  await page.getByRole('button', { name: SYNC_EN.open }).click()
  await panel.getByRole('button', { name: SYNC_EN.bind.confirm }).click()
  await expect(panel.getByRole('alert')).toContainText(`is already linked to "Holder ${String(login)}"`)
  await expect(panel.locator('[data-sync-row]')).toHaveCount(0)
  expect(((await (await page.request.get(`/api/accounts/${accountId}`)).json()) as Account).mt5_account_number).toBeNull()

  /** An account that names another login: both numbers, no question, nothing offered. */
  const other = login + 500_000
  const elsewhere = await accountBoundTo(page, other, `Elsewhere ${String(login)}`)
  await serve(page, elsewhere, login)
  await openDayOf(page, elsewhere, DAY)
  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const mismatch = panelOf(page).getByRole('alert')
  await expect(mismatch).toContainText(String(other))
  await expect(mismatch).toContainText(String(login))
  await expect(panelOf(page).getByRole('button', { name: SYNC_EN.bind.confirm })).toHaveCount(0)
  await expect(panelOf(page).locator('[data-sync-row]')).toHaveCount(0)
})

/**
 * **A preview with nothing in it closes by itself, ten seconds on — unless he touches it** (UX-5 item B1, D-501). The
 * clock is Playwright's, so the ten seconds are exact and cost none. What "nothing" means is `autoClose.test.ts`'s.
 *
 * Red-proofs, each run against this spec alone: the hook's timer never set (the first case); `onPointerMove` and
 * `onPointerDown` taken off the panel (the second); `offersNothing` answering true for a preview with rows (the third).
 */
const NOTHING: DealsSnapshot = { ...DEALS, deals: [], orders: [], balance_deals: [], balance_deal_times: [] }

test('a preview with nothing to write closes by itself after ten seconds', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, login)
  await serve(page, accountId, login, NOTHING)
  await page.clock.install()
  await openDayOf(page, accountId, DAY)

  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)
  await expect(panel).toContainText(SYNC_EN.nothingToWrite)
  await page.clock.fastForward(9_000)
  await expect(panel).toBeVisible()
  await page.clock.fastForward(1_500)
  await expect(panel).toHaveCount(0)
  // Gone as Close leaves it: the button opens it again.
  await expect(page.getByRole('button', { name: SYNC_EN.open })).toBeVisible()
})

test('the same preview stays once he has touched the panel', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, login)
  await serve(page, accountId, login, NOTHING)
  await page.clock.install()
  await openDayOf(page, accountId, DAY)

  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)
  await expect(panel).toContainText(SYNC_EN.nothingToWrite)
  await panel.hover()
  await page.clock.fastForward(30_000)
  await expect(panel).toBeVisible()
})

test('a preview with something in it never closes by itself', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, login)
  await serve(page, accountId, login)
  await page.clock.install()
  await openDayOf(page, accountId, DAY)

  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)
  await expect(panel.locator('[data-sync-row]')).toHaveCount(8)
  await page.clock.fastForward(30_000)
  await expect(panel).toBeVisible()
})
