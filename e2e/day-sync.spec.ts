import { expect, test, type Page, type Route, type TestInfo } from '@playwright/test'

import SYNC_EN from '../client/features/day-sync/locale/en.ts'
import { DEALS } from '../server/test-support/deals-snapshot.ts'
import { daySyncFingerprint } from '../server/domain/day-sync-fingerprint.ts'
import type { DaySyncAnswer } from '../server/http/day-sync.ts'
import { occurredAtFor } from '../shared/broker-clock.ts'
import { proposeDaySync } from '../shared/day-sync/propose.ts'
import type { SyncRow } from '../shared/day-sync/proposal.ts'
import type { Card } from '../shared/schemas/card.ts'
import type { Instrument } from '../shared/schemas/instrument.ts'
import { localDay } from '../shared/time.ts'
import { openDayOf } from './account-api.ts'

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
  return 61_000_000 + (slot ?? 0) * 1_000_000 + info.parallelIndex * 10_000 + (sequence += 1)
}

async function accountBoundTo(page: Page, mt5_account_number: number): Promise<string> {
  const response = await page.request.post('/api/accounts', {
    data: {
      name: 'Sync', account_type: 'PROP', broker: 'FTMO', currency: 'USD', opened_on: DAY,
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
async function serve(page: Page, accountId: string, login: number) {
  const instruments = (await (await page.request.get('/api/instruments')).json()) as Instrument[]
  const snapshot = { ...DEALS, account: { ...DEALS.account, number: login } }
  const sent: { fingerprint: string; ticked: string[] }[] = []

  const answer = async (): Promise<DaySyncAnswer> => {
    const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${DAY}`)).json()) as { cards: Card[] }
    const proposal = proposeDaySync({
      day: DAY, snapshot, instruments, binding: 'matching',
      ticketed: day.cards.filter((card) => card.mt5_ticket !== null), dayCards: day.cards,
    })
    return { connector_url: 'http://127.0.0.1:9', reading: { state: 'present' }, proposal, fingerprint: daySyncFingerprint(proposal) }
  }

  await page.route('**/api/terminal/day-sync*', async (route: Route) => {
    const request = route.request()
    if (request.method() === 'GET') {
      await route.fulfill({ json: await answer() })
      return
    }
    const body = request.postDataJSON() as { fingerprint: string; ticked: string[] }
    sent.push(body)
    const now = await answer()
    if (now.fingerprint !== body.fingerprint || now.proposal?.ok !== true) {
      await route.fulfill({ status: 409, json: { error: 'changed', answer: now } })
      return
    }
    const rows = now.proposal.rows.filter((row: SyncRow) => body.ticked.includes(row.ticket))
    const written: Card[] = []
    for (const row of rows) {
      const response = await page.request.post('/api/cards', { data: { ...row.columns, account_id: accountId, day: DAY, kind: row.kind } })
      expect(response.ok(), await response.text()).toBe(true)
      written.push((await response.json()) as Card)
    }
    await route.fulfill({ status: 201, json: { written } })
  })
  return { sent }
}

const panelOf = (page: Page) => page.getByRole('region', { name: SYNC_EN.title })

test('the preview lists his three openings, and one confirm writes the ticked ones', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, login)
  const { sent } = await serve(page, accountId, login)
  await openDayOf(page, accountId, DAY)

  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)

  /** Every row ticked by default; the two closes and three cancelled orders are counted, not written. */
  const rows = panel.locator('[data-sync-row]')
  await expect(rows).toHaveCount(3)
  await expect(panel.locator('[data-sync-row="DEAL:341997839"]')).toContainText('-0.07 USD')
  await expect(panel).toContainText(SYNC_EN.notYet(3, 2))
  await expect(panel.getByRole('button', { name: SYNC_EN.write(3) })).toBeVisible()

  /** He takes one away; the button counts what will be written. */
  await panel.locator('[data-sync-row="DEAL:342046468"]').getByRole('checkbox').uncheck()
  await panel.getByRole('button', { name: SYNC_EN.write(2) }).click()

  await expect(panel).toContainText(SYNC_EN.written(2))
  expect(sent.map((body) => body.ticked)).toEqual([['DEAL:341997839', 'DEAL:342074340']])
  expect(sent[0]?.fingerprint).toMatch(/^[0-9a-f]{64}$/)

  /** The day re-read without "Read again": both cards are on it, with the broker's figures. */
  const cards = page.locator('ol > li')
  await expect(cards).toHaveCount(2)
  await page.getByRole('button', { name: 'Unfold all' }).click()
  await expect(cards.first()).toContainText('broker 11:35:33')
  await expect(cards.first()).toContainText('-0.07 USD')

  /** And the preview, re-read, proposes only what is left. */
  await expect(rows).toHaveCount(1)
  await expect(panel).toContainText(SYNC_EN.synced(2))
})

test('a confirm against a preview that changed shows the new preview instead of writing', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, login)
  await serve(page, accountId, login)
  await openDayOf(page, accountId, DAY)

  await page.getByRole('button', { name: SYNC_EN.open }).click()
  const panel = panelOf(page)
  await expect(panel.locator('[data-sync-row]')).toHaveCount(3)

  /** Between his preview and his confirm, the gold opening is recorded some other way. */
  const gold = DEALS.deals[0]
  const response = await page.request.post('/api/cards', {
    data: {
      account_id: accountId, day: DAY, kind: 'TRADE', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: gold?.price_scaled,
      volume_lots_hundredths: 1, mt5_ticket: 'DEAL:341997839', commission_minor: -7, swap_minor: 0, mt5_broker_time: '2026-10-06T11:35:33',
    },
  })
  expect(response.ok(), await response.text()).toBe(true)

  await panel.getByRole('button', { name: SYNC_EN.write(3) }).click()
  await expect(panel).toContainText(SYNC_EN.changed)
  await expect(panel.locator('[data-sync-row]')).toHaveCount(2)
  /** Nothing was written by the stale confirm: the journal holds only the card recorded in between. */
  const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${DAY}`)).json()) as { cards: Card[] }
  expect(day.cards.map((card) => card.mt5_ticket)).toEqual(['DEAL:341997839'])
})
