import { expect, test, type Page, type Route, type TestInfo } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import SYNC_EN from '../client/features/day-sync/locale/en.ts'
import RECONCILE_EN from '../client/features/reconcile/locale/en.ts'
import RECONCILE_FA from '../client/features/reconcile/locale/fa.ts'
import SYNC_FA from '../client/features/day-sync/locale/fa.ts'
import { daySyncFingerprint } from '../server/domain/day-sync-fingerprint.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import type { DaySyncAnswer } from '../server/http/day-sync.ts'
import { DEALS } from '../server/test-support/deals-snapshot.ts'
import { occurredAtFor } from '../shared/broker-clock.ts'
import { proposeSync } from '../shared/day-sync/propose.ts'
import type { SyncRow } from '../shared/day-sync/proposal.ts'
import { reconcile, type Reconciliation } from '../shared/reconcile/reconcile.ts'
import type { Card } from '../shared/schemas/card.ts'
import type { Instrument } from '../shared/schemas/instrument.ts'
import { localDay } from '../shared/time.ts'
import { openDayOf } from './account-api.ts'

/**
 * **The reconciliation badge and "sync what's missing"** (day 23B-2) — the acceptance, on screen: his 10-06 leaves the
 * journal ⚠ against MetaTrader by exactly his five deals; one "sync what's missing" later the badge is ✅.
 *
 * **What is stubbed and what is real**, as in `day-sync.spec.ts`: the run's server points at a connector that is
 * never there (D-241), so the two terminal calls are answered in the browser — by the **real** engine
 * (`proposeSync`), the **real** fingerprint and the **real** `reconcile`, over the journal as the app's own routes
 * read it. That the server's routes compute the same is `reconciliation.integration.test.ts`'s and
 * `missing-sync.integration.test.ts`'s. What this proves is the screen. The third case stubs nothing: with no
 * connector, the badge says it cannot reconcile, and never ✅.
 */

const MEASURED_OFFSET_MINUTES = 180
const DAY = localDay(new Date(Date.parse(occurredAtFor(DEALS.deals[0]?.broker_time_unix ?? 0, MEASURED_OFFSET_MINUTES))))
const INITIAL = 1_000_000
/** MetaTrader after his five deals of the fixture: 10,000.00 − 1.21 of entry commission + 5.19 − 189.37. */
const MT5_AFTER = INITIAL - 121 + 519 - 18_937

const PROJECT_SLOT: Readonly<Record<string, number>> = { e2e: 0, 'e2e-rtl': 1 }
let sequence = 0
function loginFor(info: TestInfo): number {
  const slot = PROJECT_SLOT[info.project.name]
  expect(slot, `${info.project.name} needs a slot above`).toBeDefined()
  return 64_000_000 + (slot ?? 0) * 1_000_000 + info.workerIndex * 10_000 + (sequence += 1)
}

async function accountBoundTo(page: Page, login: number): Promise<string> {
  const response = await page.request.post('/api/accounts', {
    data: {
      name: `Reconcile ${String(login)}`, account_type: 'PROP', broker: 'FTMO', currency: 'USD', opened_on: DAY,
      initial_balance_minor: INITIAL, risk_pct_max_bp: null, rr_min_hundredths: null, mt5_account_number: login,
    },
  })
  expect(response.ok(), await response.text()).toBe(true)
  return ((await response.json()) as { id: string }).id
}

/** The two terminal calls, answered from the journal as its own routes read it — the way the server would. */
async function serve(page: Page, accountId: string, login: number) {
  const instruments = (await (await page.request.get('/api/instruments')).json()) as Instrument[]
  const snapshot = { ...DEALS, account: { ...DEALS.account, number: login, balance_minor: MT5_AFTER } }

  const read = async () => {
    const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${DAY}`)).json()) as { cards: Card[] }
    const openPlans = (await (await page.request.get(`/api/accounts/${accountId}/open-plans`)).json()) as Card[]
    const ticketed = day.cards.filter((card) => card.mt5_ticket !== null)
    const proposal = proposeSync({
      snapshot, instruments, binding: 'matching', ticketed, deletedTicketed: [], openPlans, closedPlanIds: [], clockHistory: [], balanceFacts: null, stopReads: null,
      scopeCards: day.cards, inScope: (one) => one >= DAY,
    })
    return { proposal, ticketed, scopeCards: day.cards }
  }
  const answer = async (): Promise<DaySyncAnswer> => {
    const { proposal } = await read()
    return { connector_url: 'http://127.0.0.1:9', reading: { state: 'present', account: { number: login, company: snapshot.account.company } }, proposal, fingerprint: daySyncFingerprint(proposal) }
  }

  await page.route('**/api/terminal/reconciliation*', async (route: Route) => {
    const month = (await (await page.request.get(`/api/accounts/${accountId}/months/${DAY.slice(0, 7)}`)).json()) as { balance_minor: number }
    const { proposal, ticketed, scopeCards } = await read()
    const body: Reconciliation = reconcile(month.balance_minor, MT5_AFTER, {
      state: 'read', snapshot, proposal, ticketed, scopeCards, openedOn: DAY, initialBalanceMinor: INITIAL, clockHistory: [],
    })
    await route.fulfill({ json: body })
  })
  await page.route('**/api/terminal/missing-sync*', async (route: Route) => {
    const request = route.request()
    if (request.method() === 'GET') {
      await route.fulfill({ json: await answer() })
      return
    }
    const body = request.postDataJSON() as { fingerprint: string; ticked: string[] }
    const now = await answer()
    if (now.fingerprint !== body.fingerprint || now.proposal?.ok !== true) {
      await route.fulfill({ status: 409, json: { error: 'changed', answer: now } })
      return
    }
    const written: Card[] = []
    for (const row of now.proposal.rows.filter((one: SyncRow) => body.ticked.includes(one.ticket))) {
      // The stand-in writes through the form's own create, which rightly refuses the position: only the sync writes it (0023).
      const columns = Object.fromEntries(Object.entries(row.columns).filter(([column]) => column !== 'mt5_position_ticket'))
      const response = await page.request.post('/api/cards', { data: { ...columns, account_id: accountId, day: row.day, kind: row.kind } })
      expect(response.ok(), await response.text()).toBe(true)
      written.push((await response.json()) as Card)
    }
    await route.fulfill({ status: 201, json: { written } })
  })
}

test('⚠ by his five deals, every cause named; one “sync what’s missing” later, ✅', async ({ page }, info) => {
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, login)
  await serve(page, accountId, login)
  await openDayOf(page, accountId, DAY)

  const badge = page.locator('[data-reconcile]')
  await expect(badge).toHaveAttribute('data-reconcile', 'differs')
  await expect(badge).toHaveText(`⚠ Off from MetaTrader by -185.39 USD`)

  await page.getByRole('button', { name: RECONCILE_EN.syncMissing }).click()
  const dialog = page.getByRole('dialog', { name: RECONCILE_EN.title })
  await expect(dialog.locator('[data-reconcile-cause="unsynced"]')).toHaveCount(5)
  await expect(dialog).toContainText(RECONCILE_EN.allExplained)

  const panel = dialog.getByRole('region', { name: SYNC_EN.missingTitle })
  // His five deals, ticked; his three cancelled orders are plan rows too, unticked (23B-5), so the confirm still writes five.
  await expect(panel.locator('[data-sync-row^="DEAL:"]')).toHaveCount(5)
  await expect(panel.locator('[data-sync-row^="ORDER:"]').getByRole('checkbox', { checked: true })).toHaveCount(0)
  await expect(panel.locator('[data-sync-day]').first()).toHaveText(DAY)
  await panel.getByRole('button', { name: SYNC_EN.write(5) }).click()

  /** The page re-read after the write, and the badge with it: no "Read again", no timer. */
  await expect(page.locator('[data-reconcile]')).toHaveAttribute('data-reconcile', 'reconciled')
  await expect(page.locator('[data-reconcile]')).toHaveText(RECONCILE_EN.reconciled)
  await expect(page.getByText('9,814.61').first()).toBeVisible()
})

test('cannot reconcile when no connector answers — never ✅', async ({ page }, info) => {
  const accountId = await accountBoundTo(page, loginFor(info))
  await openDayOf(page, accountId, DAY)
  const badge = page.locator('[data-reconcile]')
  await expect(badge).toHaveAttribute('data-reconcile', 'unavailable')
  await expect(badge).toContainText(RECONCILE_EN.cannot)
  await expect(badge).toContainText(RECONCILE_EN.unavailable.connector)
})

test.describe('in Farsi', () => {
  test.use({
    storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }] }] },
  })

  test('⚠ then ✅, in Farsi words', async ({ page }, info) => {
    const login = loginFor(info)
    const accountId = await accountBoundTo(page, login)
    await serve(page, accountId, login)
    await openDayOf(page, accountId, DAY)

    const badge = page.locator('[data-reconcile]')
    await expect(badge).toHaveText('⚠ اختلاف با متاتریدر: -185.39 USD')
    await page.getByRole('button', { name: RECONCILE_FA.syncMissing }).click()
    const panel = page.getByRole('dialog', { name: RECONCILE_FA.title }).getByRole('region', { name: SYNC_FA.missingTitle })
    await panel.getByRole('button', { name: SYNC_FA.write(5) }).click()
    await expect(page.locator('[data-reconcile]')).toHaveText(RECONCILE_FA.reconciled)
  })
})
