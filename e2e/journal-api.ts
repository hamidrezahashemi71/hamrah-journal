import { expect, type Page } from '@playwright/test'

import type { CreateCardInput } from '../shared/schemas/card-input.ts'
import { EXIT_FACT_COLUMNS } from '../shared/schemas/exit-facts.ts'
import { DayRulesSchema, type GuardSettings } from '../shared/schemas/guard-settings.ts'
import { localDay } from '../shared/time.ts'

/**
 * **Cards written through the API the dialogs post to** (14) — for the specs whose subject is what the page derives
 * from several cards (open risk, the daily limit), not how a card is typed. Typing is `form-cases.ts`' subject.
 *
 * A new file rather than an addition to `helpers.ts`, which every spec reads.
 */

/** The account the page is on, from its hash (`#/accounts/:id/:month?day=`). */
export function accountOnPage(page: Page): string {
  const [, accountId] = /#\/accounts\/([^/?]+)\//.exec(page.url()) ?? []
  expect(accountId, 'the page is on an account').toBeDefined()
  return String(accountId)
}

/** Today and the day before it, as the app files them — the same `localDay` on the same clock. */
export function todayAndYesterday(): { today: string; yesterday: string } {
  const now = new Date()
  const before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12)
  return { today: localDay(now), yesterday: localDay(before) }
}

/**
 * **The columns of a sync row that only a sync may write**, which the create route therefore refuses: the position
 * behind a `#trade` (0023) and a `#result`'s three exit facts (0024, D-460). The specs that stand in for the day sync
 * write its rows through the form's own create — there is no connector to sync from (D-241) — so they leave these out.
 * What a real sync writes into them is the integration tests' to hold.
 */
const SYNC_ONLY = ['mt5_position_ticket', ...EXIT_FACT_COLUMNS] as readonly string[]

export function withoutSyncOnly(columns: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(columns).filter(([column]) => !SYNC_ONLY.includes(column)))
}

export async function postCard(page: Page, card: CreateCardInput): Promise<{ id: string }> {
  const response = await page.request.post('/api/cards', { data: card })
  expect(response.status(), `the ${card.kind} card was written: ${await response.text()}`).toBe(201)
  return (await response.json()) as { id: string }
}

/**
 * **The account's open plans, as the server holds them** — what the «پلن‌های باز» strip listed until UX-6A item 3
 * (D-811) took it off the page. A spec that needs "nothing open" or "this plan is open" reads the route the strip read.
 */
export async function openPlansOf(page: Page, accountId: string = accountOnPage(page)): Promise<{ id: string; body: string }[]> {
  const response = await page.request.get(`/api/accounts/${accountId}/open-plans`)
  expect(response.ok(), 'the open plans read').toBe(true)
  return (await response.json()) as { id: string; body: string }[]
}

export async function patchAccount(page: Page, accountId: string, patch: Record<string, unknown>): Promise<void> {
  const response = await page.request.patch(`/api/accounts/${accountId}`, { data: patch })
  expect(response.ok(), 'the account was updated').toBe(true)
}

/** Gold, long from 4400.00 — a position whose money risk is `stop distance × lots × $100`. */
export function goldPlan(accountId: string, day: string, stopScaled: number, lotsHundredths: number): CreateCardInput {
  return {
    account_id: accountId,
    kind: 'PLAN',
    day,
    symbol: 'XAUUSD',
    direction: 'LONG',
    entry_price_scaled: 440_000,
    stop_price_scaled: stopScaled,
    target_price_scaled: 440_400,
    volume_lots_hundredths: lotsHundredths,
    risk_pct_bp: 100,
    risk_input_mode: 'PERCENT',
  }
}

/**
 * His «show the balance during the day» switch ON for this account (Settings → «قوانین روز», GREEN-2) — the account's
 * other day rules as stored. A PROP account has it off until he says otherwise.
 */
export async function showBalanceDuringDay(page: Page, accountId: string): Promise<void> {
  const stored = (await (await page.request.get(`/api/live/accounts/${accountId}/guard-settings`)).json()) as GuardSettings
  // Whatever «قوانین روز» holds today, as the schema names it — a rule added later rides along.
  const rules = Object.fromEntries(Object.keys(DayRulesSchema.shape).map((key) => [key, stored[key as keyof GuardSettings]]))
  const saved = await page.request.put(`/api/live/accounts/${accountId}/day-rules`, {
    data: { ...rules, balance_intraday: 1 },
  })
  expect(saved.ok(), await saved.text()).toBe(true)
}

export function loss(accountId: string, day: string, lossMinor: number): CreateCardInput {
  return { account_id: accountId, kind: 'RESULT', day, profit_minor: 0, loss_minor: lossMinor }
}
