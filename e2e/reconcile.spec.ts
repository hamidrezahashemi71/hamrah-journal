import { expect, test, type Page, type Route, type TestInfo } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { VEIL_PIN_KEY } from '../client/features/day-rules/veil.ts'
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
import { showBalanceDuringDay, withoutSyncOnly } from './journal-api.ts'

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
  const instruments = (await (await page.request.get(`/api/accounts/${accountId}/instruments`)).json()) as Instrument[]
  const snapshot = { ...DEALS, account: { ...DEALS.account, number: login, balance_minor: MT5_AFTER } }

  const read = async () => {
    const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${DAY}`)).json()) as { cards: Card[] }
    const openPlans = (await (await page.request.get(`/api/accounts/${accountId}/open-plans`)).json()) as Card[]
    const ticketed = day.cards.filter((card) => card.mt5_ticket !== null)
    const proposal = proposeSync({
      snapshot, instruments, binding: 'matching', ticketed, deletedTicketed: [], openPlans, closedPlanIds: [], executorTickets: [], clockHistory: [], balanceFacts: null, stopReads: null,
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
      // The stand-in writes through the form's own create, which rightly refuses what only the sync writes (0023, 0024).
      const columns = withoutSyncOnly(row.columns)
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
  await expect(badge).toHaveAttribute('title', `⚠ Off from MetaTrader by -185.39 USD`)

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

/**
 * **One line inside the balance tile, the whole sentence its tooltip** (BUG-2's leftover, STOP-HIST-1 item 6): at a
 * phone's width the longest badge — ⚠ and the difference, with «sync what's missing» beside it — is cut with an
 * ellipsis, never wrapped onto a second line that would move the rows under the tile. The button stays whole.
 */
test('stays one line inside the tile at a phone’s width, and says the whole of itself on hover', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 900 })
  const login = loginFor(info)
  const accountId = await accountBoundTo(page, login)
  await serve(page, accountId, login)
  await openDayOf(page, accountId, DAY)
  const badge = page.locator('[data-reconcile]')
  await expect(badge).toHaveAttribute('data-reconcile', 'differs')
  await expect(badge).toHaveAttribute('title', `⚠ Off from MetaTrader by -185.39 USD`)
  const button = page.getByRole('button', { name: RECONCILE_EN.syncMissing })
  const [text, sync, tile] = [await badge.boundingBox(), await button.boundingBox(), await page.locator('[data-balance-tile]').boundingBox()]
  expect(text !== null && sync !== null && tile !== null, 'laid out').toBe(true)
  if (text === null || sync === null || tile === null) return
  // One row: the text and the button share a line — the text's middle is inside the button's height.
  const middle = text.y + text.height / 2
  expect(middle > sync.y && middle < sync.y + sync.height, 'the text and the button on one line').toBe(true)
  for (const box of [text, sync]) expect(box.x >= tile.x - 1 && box.x + box.width <= tile.x + tile.width + 1, 'inside the tile').toBe(true)
})

/**
 * **The dialog reads the veil of the account it reconciles, and offers that account's eye** (the owner, 2026-12-04,
 * decision 1; D-1144): on `#/accounts` the app's day rules are the last account's he was on — none, in a fresh browser —
 * so after item 0 (D-1142) every other account's two balances were «••••» with no eye. Without the veil's pin (its subject,
 * as `day-rules.spec.ts`); the mood picker's and the rest stay. A PROP account's balance is off by default.
 */
const PINS_BUT_THE_VEIL = HARNESS_PINS.filter((pin) => pin.name !== VEIL_PIN_KEY)

test.describe('the balance’s veil in the dialog — its own account’s', () => {
  test.use({
    storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }, ...PINS_BUT_THE_VEIL] }] },
  })

  /** Its rules are read once its dialog opens, not for every row of the page (data-integrity-reviewer, finding 2). */
  async function dialogOf(page: Page, accountId: string) {
    const reads: string[] = []
    page.on('request', (request) => { if (request.url().includes(`/api/day-mood/accounts/${accountId}/today`)) reads.push(request.url()) })
    await page.goto('/#/accounts')
    const row = page.locator(`[data-account-row="${accountId}"]`)
    await expect(row.locator('[data-reconcile]')).toHaveAttribute('data-reconcile', 'differs')
    await page.waitForTimeout(500) // a read the closed dialog asked for would be on its way by now
    expect(reads).toEqual([])
    await row.getByRole('button', { name: RECONCILE_EN.syncMissing }).click()
    await expect.poll(() => reads.length).toBeGreaterThan(0) // its read, on opening (in dev, React's StrictMode sends it twice)
    return page.getByRole('dialog', { name: RECONCILE_EN.title })
  }

  test('hidden by its own rules: «••••», and its own eye lifts it', async ({ page }, info) => {
    const login = loginFor(info)
    const accountId = await accountBoundTo(page, login)
    await serve(page, accountId, login)
    const dialog = await dialogOf(page, accountId)
    await expect(dialog).toContainText('Journal •••• · MetaTrader ••••')
    await dialog.locator(`[data-veil-eye="${accountId}"]`).click()
    await expect(dialog).toContainText('Journal 10,000.00 USD · MetaTrader 9,814.61 USD')
  })

  test('shown by its own rules, whoever’s the app reads: its two balances, and no eye', async ({ page }, info) => {
    const login = loginFor(info)
    const accountId = await accountBoundTo(page, login)
    await showBalanceDuringDay(page, accountId)
    await serve(page, accountId, login)
    const dialog = await dialogOf(page, accountId)
    await expect(dialog).toContainText('Journal 10,000.00 USD · MetaTrader 9,814.61 USD')
    await expect(dialog.locator('[data-veil-eye]')).toHaveCount(0)
  })
})

test.describe('in Farsi', () => {
  test.use({
    storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] },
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
