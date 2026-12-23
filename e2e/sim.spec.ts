import crypto from 'node:crypto'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import type { GuardStatus } from '../shared/live-guard/status.ts'
import type { AlertEvent } from '../shared/schemas/alert-event.ts'
import type { Card } from '../shared/schemas/card.ts'
import { openDb } from '../server/db/connection.ts'
import { dataPathsOf } from '../server/db/paths.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { blur, tokenColour, unfoldAll } from './helpers.ts'
import { goldPlan } from './journal-api.ts'
import { SIM_DAY, SIM_LOGIN, SIM_NEXT_DAY, startSimulator, type Simulator } from './sim-harness.ts'
import { secondLegShut } from './sim-second-leg.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **The simulator, end to end** (SIM-1's one e2e): his journal started a second time on a played day — a real replay,
 * a real SIM journal with its clock preload and its live guard on, the SIM page with its clock. Nothing is stubbed:
 * the page lands on the replayed day, an #analysis and a #plan are saved under it, the clock plays at 30×, the guard
 * watches that broker day (R4 judged), and a mood that ends the day fires R29 — while no quote reads stale.
 *
 * One simulator per shard, so it runs once, in the default project — `e2e-rtl` ignores this file (`playwright.config.ts`).
 */
test.describe.configure({ mode: 'serial' })

let sim: Simulator
test.beforeAll(async () => { sim = await startSimulator() })
test.afterAll(async () => { await sim.stop() })

const api = (path: string): string => `${sim.web}${path}`

async function english(page: Page): Promise<void> {
  await page.addInitScript((pins) => {
    for (const { name, value } of pins) window.localStorage.setItem(name, value)
  }, [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }, ...HARNESS_PINS])
}

async function guardOf(page: Page, accountId: string): Promise<{ guard: GuardStatus; alerts: AlertEvent[] }> {
  const response = await page.request.get(api(`/api/live/accounts/${accountId}/alerts?day=${SIM_DAY}`))
  expect(response.ok()).toBe(true)
  return (await response.json()) as { guard: GuardStatus; alerts: AlertEvent[] }
}

test('a replayed day: the page lands on it, cards file under it, the clock plays, the guard judges it', async ({ page }) => {
  test.setTimeout(180_000)
  await english(page)

  // The practice account the simulator opened with, bound to the replay's login (F2, D-741) — and gold defined from the
  // replay's own /symbol.
  const listed = (await (await page.request.get(api('/api/accounts'))).json()) as { id: string; account_type: string; mt5_account_number: number | null; opened_on: string }[]
  expect(listed).toEqual([expect.objectContaining({ account_type: 'SIM', mt5_account_number: SIM_LOGIN, opened_on: SIM_DAY })])
  const accountId = listed[0]?.id ?? ''
  const defined = await page.request.post(api('/api/terminal/definitions/XAUUSD'))
  expect(defined.ok(), await defined.text()).toBe(true)

  // The page lands on the played day — by its own clock, not his — and says it is the simulator.
  await page.goto(`${sim.web}/`)
  await expect(page).toHaveURL(new RegExp(`day=${SIM_DAY}`))
  await expect(page).toHaveTitle('hamrah — simulator')
  const bar = page.locator('[data-sim-bar]')
  await expect(bar).toContainText('Wednesday')
  await expect(bar.locator(`[data-sim-day="${SIM_DAY}"]`)).toBeVisible()
  await expect(bar).toContainText('01:05') // paused at the day's first bar: nothing was quoted by 01:00 (SIM-K3)
  await expect(bar.locator('[data-sim-quote]')).toHaveText('XAUUSD Bid 2900.00 · Ask 2900.16') // the forming bar's open (F5)

  // His first run (F3, D-742): a page left on a day the played market has not reached — 22 Oct after a restart on
  // 21 Oct — goes to the clock's day, and the day tabs select it.
  await page.goto(`${sim.web}/#/accounts/${accountId}/2025-03?day=2025-03-13`)
  await expect(page).toHaveURL(new RegExp(`day=${SIM_DAY}`))
  // The selected tab by its accessible name — the date; the cell itself says the weekday (UX-14 item 1, D-1198).
  await expect(page.getByRole('tab', { selected: true })).toHaveAttribute('aria-label', /^12 Mar,/)

  // An #analysis through the form, Ctrl+Enter — and a #plan — filed under the played day.
  await newCardButton(page, 'ANALYSIS').click()
  // The form's own text box: the sizing panel beside it also has an «Entry» (seen red in the full run).
  await page.getByRole('dialog').getByRole('textbox', { name: 'Entry' }).fill('Asia range on the replayed day')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByRole('dialog')).toBeHidden()
  const plan = await page.request.post(api('/api/cards'), { data: goldPlan(accountId, SIM_DAY, 289_800, 10) })
  expect(plan.status(), await plan.text()).toBe(201)
  const day = (await (await page.request.get(api(`/api/accounts/${accountId}/days/${SIM_DAY}`))).json()) as { cards: { kind: string; occurred_at: string }[] }
  expect(day.cards.map((card) => card.kind).sort()).toEqual(['ANALYSIS', 'PLAN'])
  expect(day.cards.every((card) => card.occurred_at.startsWith(SIM_DAY))).toBe(true)

  // Play at 30×: a minute of the day every two seconds.
  const clockOf = async (): Promise<number> => Number(await bar.locator('[data-sim-clock]').getAttribute('data-sim-clock'))
  const before = await clockOf()
  await bar.locator('[data-chip="30"]').click()
  const shown = bar.locator('[data-sim-clock]')
  const stillAt = (await shown.textContent()) ?? ''
  await bar.locator('[data-sim-op="play"]').click()
  // F5: the clock is seen to run — at 30× its minute turns every two seconds, and the dot says it plays.
  await expect(shown).not.toHaveText(stillAt, { timeout: 3_000 })
  await expect(bar.locator('[data-live="true"]')).toBeVisible()
  await expect.poll(clockOf, { timeout: 20_000 }).toBeGreaterThanOrEqual(before + 180)

  // The guard watches this account on the played broker day: its clock measured (SIM-C14), R4 judged on no position.
  await expect.poll(async () => (await guardOf(page, accountId)).guard, { timeout: 60_000 })
    .toMatchObject({ state: 'watching', broker_day: SIM_DAY, login: SIM_LOGIN })

  // A mood that ends the day (R29), set on the played day.
  const mood = await page.request.post(api(`/api/day-mood/accounts/${accountId}/days/${SIM_DAY}`), { data: { mood: 'GREEDY', note: '' } })
  expect(mood.ok(), await mood.text()).toBe(true)
  await expect.poll(async () => (await guardOf(page, accountId)).alerts.map((alert) => alert.rule), { timeout: 60_000 }).toContain('R29')

  // And while it played, the quote was the played day's and fresh — never stale.
  await bar.locator('[data-sim-op="pause"]').click()
  const quote = (await (await page.request.get(api(`/api/terminal/quote/XAUUSD?account=${accountId}`))).json()) as { state: string }
  expect(quote.state).toBe('present')
})

/**
 * **Idea to «ارسال», with no figure typed** (PLAN-3 item 4; S1, S2, P2). A saved #analysis whose answer holds one
 * scenario — a sell at yesterday's high, 2902.50 — becomes a whole plan in one press: the entry on the level, the stop
 * one ATR (1.40, the fixture's every M5 range) past it, the next level down as the target, the panel's lots at the
 * rule's grade, each with its source beside it. Its play opens on «Main» (HOUG-1 item 8, the owner's ruling of
 * 2026-11-19, D-1026 — reversing D-992's added press), so Ctrl+Enter saves it; one press on its card opens the send
 * dialog with «ارسال» enabled. The presses are counted, and the count is a constant: raising it is red. Nothing is sent, and the plan is put away after, so the next
 * test plays this day as it found it.
 */
const IDEA_TO_SEND_PRESSES = 3

/** What «ذخیره به‌عنوان #analysis» leaves behind, written into the SIM journal's own file: an answer pointing at its card. */
function seedAnswer(journalRoot: string, accountId: string, day: string, cardId: string, body: string): void {
  const db = openDb(dataPathsOf(journalRoot).dbFile)
  try {
    const thread = crypto.randomUUID()
    const at = `${day}T03:05:00+02:00`
    db.prepare('INSERT INTO ai_threads (id, account_id, broker_day, created_at) VALUES (?, ?, ?, ?)').run(thread, accountId, day, at)
    db.prepare(`INSERT INTO ai_messages (id, thread_id, seq, role, body, image_count, gate, model, input_tokens, output_tokens, outcome, saved_card_id, created_at)
                VALUES (?, ?, 1, 'AI', ?, 0, 'ANY', 'claude-sonnet-5-5', 1000, 200, 'ANSWERED', ?, ?)`).run(crypto.randomUUID(), thread, body, cardId, at)
  } finally {
    db.close()
  }
}

test('idea to send: a scenario on a saved #analysis is a whole plan, ready to send in four presses with no figure typed (PLAN-3, PLAY-1A)', async ({ page }) => {
  test.setTimeout(240_000)
  await english(page)
  const accounts = (await (await page.request.get(api('/api/accounts'))).json()) as { id: string }[]
  const accountId = accounts[0]?.id ?? ''

  // --- What he has set up before the moment (not the journey): the executor's switch, his 1 % rule, the next day (the
  // first test's mood ended this one, R29), and a range day — so the rule grades the plan B.
  expect((await page.request.put(api(`/api/live/accounts/${accountId}/exec-rules`), { data: { executor_enabled: 1, plan_lapse_minutes: 60 } })).ok()).toBe(true)
  expect((await page.request.patch(api(`/api/accounts/${accountId}`), { data: { risk_pct_max_bp: 100 } })).ok()).toBe(true)
  await page.goto(`${sim.web}/`)
  const bar = page.locator('[data-sim-bar]')
  await bar.locator('[data-sim-op="next_day"]').click()
  await expect(bar.locator(`[data-sim-day="${SIM_NEXT_DAY}"]`)).toBeVisible()
  expect((await page.request.post(api(`/api/day-context/accounts/${accountId}/days/${SIM_NEXT_DAY}`), { data: { context: 'RANGE', note: '', source: 'OWNER', symbol: 'XAUUSD' } })).ok()).toBe(true)

  // The idea: an #analysis, and Claude's answer it was saved from — one scenario, on yesterday's high.
  const scenario = { symbol: 'XAUUSD', direction: 'SHORT', entry: '2902.50', stop: '2905.00', target: '2895.00', trigger: 'کندل نزولی M5', invalidation: 'بسته‌شدن بالای سقف' }
  const made = await page.request.post(api('/api/cards'), { data: { account_id: accountId, kind: 'ANALYSIS', day: SIM_NEXT_DAY, body: 'فروش در سقف دیروز.' } })
  expect(made.status(), await made.text()).toBe(201)
  const analysisId = ((await made.json()) as { id: string }).id
  seedAnswer(sim.journalRoot, accountId, SIM_NEXT_DAY, analysisId, `فروش در سقف دیروز.\n\`\`\`scenario\n${JSON.stringify(scenario)}\n\`\`\``)
  // The guard watches the new day and has sized it — what the panel's lots are read from.
  await expect.poll(async () => {
    const guard = (await (await page.request.get(api(`/api/live/accounts/${accountId}/alerts?day=${SIM_NEXT_DAY}`))).json() as { guard: GuardStatus }).guard
    return guard.state === 'watching' && guard.broker_day === SIM_NEXT_DAY && guard.sizing !== null
  }, { timeout: 60_000 }).toBe(true)
  await page.reload()

  let presses = 0
  const press = async (what: Locator | string): Promise<void> => {
    presses += 1
    if (typeof what === 'string') await page.keyboard.press(what)
    else await what.click()
  }
  const dialogs = page.getByRole('dialog')

  // --- 1: «ساخت #plan» on the card. Every figure is in, each with where it came from.
  await press(page.locator(`[data-card-id="${analysisId}"] [data-plan-build="scenario"]`))
  await expect(dialogs).toHaveCount(1)
  const box = (label: string) => dialogs.getByLabel(label, { exact: true })
  await expect(box('Entry')).toHaveValue('2902.50')
  await expect(box('Stop')).toHaveValue('2903.90')
  await expect(box('Target')).toHaveValue('2899.60')
  await expect(box('Volume (lots)')).not.toHaveValue('')
  await expect(dialogs.locator('[data-price-note="entry"] [data-source="LEVEL"]')).toHaveText('from Yesterday’s high')
  await expect(dialogs.locator('[data-price-note="stop"] [data-source="STOP"]')).toHaveText('zone edge + ATR×1.00 (BLSH)')
  await expect(dialogs.locator('[data-price-note="target"] [data-source="TARGET"]')).toHaveText('next level: Yesterday’s low')
  await expect(dialogs.locator('[data-source="PANEL"]')).toHaveText('panel')
  await expect(dialogs.locator('[data-plan-grade="B"] [data-source="RULE"]')).toHaveText('rule: range')
  // PLAN-CANCEL-1A (D-1043): the invalidation is the «لغو ساختاری» box's — its closed line, its level the structure's.
  await expect(dialogs.locator('[data-plan-cancel-holds]')).toContainText('invalidation: M5 close above 2902.50')
  await expect(dialogs.locator('[data-plan-cancel-source]')).toHaveText('From the structure')
  await expect(dialogs.locator('[data-exec-rules]')).not.toContainText('Invalidation')
  await expect(dialogs.locator('[data-source="MANUAL"]')).toHaveCount(0)

  // --- 2: his play opened on «Main» (HOUG-1, D-1026) — a press would clear it; Ctrl+Enter saves it.
  await expect(dialogs.locator('[data-chips="plan-play"]')).toHaveAttribute('data-value', 'NONE')
  await press('Control+Enter')
  await expect(dialogs).toHaveCount(0)
  const day = (await (await page.request.get(api(`/api/accounts/${accountId}/days/${SIM_NEXT_DAY}`))).json()) as { cards: Card[] }
  const plan = day.cards.find((card) => card.analysis_card_id === analysisId)
  const planId = plan?.id ?? ''

  // --- 3: «ارسال به متاتریدر» on its card — and «ارسال» is enabled, the rules it is written with beside it.
  await press(page.locator(`[data-card-id="${planId}"] [data-executor-send]`))
  await expect(dialogs).toHaveCount(1)
  await expect(dialogs.locator('[data-exec-rules]')).toContainText('At 1R (2901.10): break-even')
  await expect(dialogs.locator('[data-executor-confirm]')).toBeEnabled({ timeout: 60_000 })
  expect(presses).toBeLessThanOrEqual(IDEA_TO_SEND_PRESSES)

  // Nothing was typed: the plan is what the press built — no edit after its creation, every figure its derivation's.
  expect(plan).toMatchObject({ entry_price_scaled: 290_250, stop_price_scaled: 290_390, target_price_scaled: 289_960, grade: 'B', at_1r_action: 'BREAKEVEN' })
  expect(plan?.plan_sources).toMatchObject({ level: { source: 'PREV_DAY_HIGH', scaled: 290_250 }, atr_scaled: 140, grade: { rule: 'B', reason: 'RANGE' } })
  expect(plan?.volume_lots_hundredths).toBe(plan?.plan_sources?.lots_hundredths)
  expect((await (await page.request.get(api(`/api/cards/${planId}/revisions`))).json() as unknown[]).length).toBe(1)

  // Esc closes it, and nothing was sent. The plan and its analysis are put away for the next test's day.
  await page.keyboard.press('Escape')
  await expect(dialogs).toHaveCount(0)
  for (const id of [planId, analysisId]) expect((await page.request.delete(api(`/api/cards/${id}`))).ok()).toBe(true)
})

/**
 * **The same four presses from an #analysis he wrote himself** (UX-7 item 8, D-843, D-844; owner, 2026-10-31): no
 * answer of Claude's — the chat is off in the simulator. «افزودن سناریو» in the card's own form writes the block he
 * never sees, the card draws it as rows, and «ساخت #plan» on it builds the plan as from an answer. Writing the card is
 * before the moment, as the answer's seed is above; the presses are counted from the saved card. The day, the range
 * context and the executor's switch are the test above's.
 */
test('idea to send from a hand-written #analysis: «افزودن سناریو», then the same four presses (UX-7 item 8, PLAY-1A)', async ({ page }) => {
  test.setTimeout(240_000)
  await english(page)
  const accounts = (await (await page.request.get(api('/api/accounts'))).json()) as { id: string }[]
  const accountId = accounts[0]?.id ?? ''
  await page.goto(`${sim.web}/`)
  await expect(page.locator('[data-sim-bar]').locator(`[data-sim-day="${SIM_NEXT_DAY}"]`)).toBeVisible()
  const dialogs = page.getByRole('dialog')
  const box = (label: string) => dialogs.getByLabel(label, { exact: true })

  // His card, through its form: his words, then the scenario's boxes — gold already chosen, the account's one symbol.
  await blur(page)
  await page.keyboard.press('1')
  await box('Entry').fill('فروش در سقف دیروز.')
  await dialogs.locator('[data-scenario-add]').click()
  await expect(box('Symbol')).toHaveAttribute('data-value', 'XAUUSD')
  await box('Direction').click()
  await page.locator('[role="option"][data-value="SHORT"]').click()
  await box('Entry price').fill('2902.50')
  await box('Stop').fill('2905.00')
  await box('Target').fill('2895.00')
  await dialogs.locator('[data-scenario-field="trigger"]').fill('کندل نزولی M5')
  await dialogs.locator('[data-scenario-field="invalidation"]').fill('بسته‌شدن بالای سقف')
  await page.keyboard.press('Control+Enter')
  await expect(dialogs).toHaveCount(0)
  const written = (await (await page.request.get(api(`/api/accounts/${accountId}/days/${SIM_NEXT_DAY}`))).json()) as { cards: Card[] }
  const analysisId = written.cards.find((card) => card.body.startsWith('فروش در سقف دیروز.'))?.id ?? ''

  // The card draws it as rows — never the block — and offers «ساخت #plan» from it, folded (his words and the button) or open.
  const card = page.locator(`[data-card-id="${analysisId}"]`)
  await expect(card.locator('[data-plan-build="scenario"]')).toBeVisible()
  await expect(card).not.toContainText('```')
  await unfoldAll(page)
  await expect(card.locator('[data-scenario-rows]')).toContainText('Short XAUUSD · Entry price 2902.50 · Stop 2905.00 · Target 2895.00')
  await expect(card).not.toContainText('```')
  await expect(card).not.toContainText('"direction"')

  let presses = 0
  const press = async (what: Locator | string): Promise<void> => {
    presses += 1
    if (typeof what === 'string') await page.keyboard.press(what)
    else await what.click()
  }
  // --- 1: «ساخت #plan» on his card — the entry on the level, as from an answer.
  await press(card.locator('[data-plan-build="scenario"]'))
  await expect(dialogs).toHaveCount(1)
  await expect(box('Entry')).toHaveValue('2902.50')
  await expect(dialogs.locator('[data-price-note="entry"] [data-source="LEVEL"]')).toHaveText('from Yesterday’s high')
  await expect(dialogs.locator('[data-plan-grade="B"] [data-source="RULE"]')).toHaveText('rule: range')
  // --- 2: his play opened on «Main» (HOUG-1, D-1026) — a press would clear it; Ctrl+Enter saves it.
  await expect(dialogs.locator('[data-chips="plan-play"]')).toHaveAttribute('data-value', 'NONE')
  await press('Control+Enter')
  await expect(dialogs).toHaveCount(0)
  const day = (await (await page.request.get(api(`/api/accounts/${accountId}/days/${SIM_NEXT_DAY}`))).json()) as { cards: Card[] }
  const plan = day.cards.find((one) => one.analysis_card_id === analysisId)
  const planId = plan?.id ?? ''
  // --- 3: «ارسال به متاتریدر» on its card — «ارسال» enabled.
  await press(page.locator(`[data-card-id="${planId}"] [data-executor-send]`))
  await expect(dialogs.locator('[data-executor-confirm]')).toBeEnabled({ timeout: 60_000 })
  expect(presses).toBeLessThanOrEqual(IDEA_TO_SEND_PRESSES)
  expect(plan).toMatchObject({ entry_price_scaled: 290_250, grade: 'B', plan_sources: { level: { source: 'PREV_DAY_HIGH', scaled: 290_250 }, proposal: null } })

  await page.keyboard.press('Escape')
  await expect(dialogs).toHaveCount(0)
  for (const id of [planId, analysisId]) expect((await page.request.delete(api(`/api/cards/${id}`))).ok()).toBe(true)
})

test('a plan sent from its card is PLACED, FILLED and closed by the replay; a manual Buy from the bar is a #trade «دستی», live in its chip while it plays (SIM-2; UX-13 item 3)', async ({ page }) => {
  test.setTimeout(240_000)
  await english(page)
  const accounts = (await (await page.request.get(api('/api/accounts'))).json()) as { id: string }[]
  const accountId = accounts[0]?.id ?? ''
  // «اجرای پلن از ژورنال» on, as he turns it on in Settings → «Account».
  expect((await page.request.put(api(`/api/live/accounts/${accountId}/exec-rules`), { data: { executor_enabled: 1, plan_lapse_minutes: 60 } })).ok()).toBe(true)
  // The next day: the first test's mood ended the played day (R29), and S6 rightly refuses a send on it. The journey
  // test before this one has already moved the clock there.
  await page.goto(`${sim.web}/`)
  const bar = page.locator('[data-sim-bar]')
  await expect(bar.locator(`[data-sim-day="${SIM_NEXT_DAY}"]`)).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`day=${SIM_NEXT_DAY}`)) // the page follows its clock's day (F3)

  // His rule: 1 % of the balance a trade (R4, S3). The plan is drawn at 1.00 lot — 180.00 to the stop, over that cap —
  // and fixed in the send dialog itself (PLAN-2 item 2): «اصلاح» → the risk % → 0.10 % → saved → S3 ✓ → «Send».
  expect((await page.request.patch(api(`/api/accounts/${accountId}`), { data: { risk_pct_max_bp: 100 } })).ok()).toBe(true)
  // A BUY_LIMIT under the lows of each twenty minutes (2899.60 bid, 2899.76 ask), its target over the highs. It names its
  // play, as every plan his form writes does since PLAY-1A (D-992) — «بدون پلی» — so the fix below is about S3 alone.
  const plan = await page.request.post(api('/api/cards'), {
    data: { account_id: accountId, kind: 'PLAN', day: SIM_NEXT_DAY, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 289_980, stop_price_scaled: 289_800, target_price_scaled: 290_180, volume_lots_hundredths: 100, risk_pct_bp: 180, risk_input_mode: 'PERCENT', setup_id: 'NONE' },
  })
  expect(plan.status(), await plan.text()).toBe(201)
  const planId = ((await plan.json()) as { id: string }).id
  const revisions = async (): Promise<number> => ((await (await page.request.get(api(`/api/cards/${planId}/revisions`))).json()) as unknown[]).length
  const before = await revisions()

  // The guard judges the new day on its next tick: every row ✓ but the risk cap.
  const shut = async (): Promise<string[]> => ((await (await page.request.get(api(`/api/executor/plans/${planId}/preflight`))).json()) as { verdict: { rows: { gate: string; pass: boolean }[] } })
    .verdict.rows.filter((row) => !row.pass).map((row) => row.gate)
  await expect.poll(shut, { timeout: 60_000 }).toEqual(['S3'])
  await page.reload()
  await unfoldAll(page)
  await expect(bar.locator('[data-sim-slippage="0"]')).toHaveText('Slippage 0 pt')
  await page.locator(`[data-card-id="${planId}"] [data-executor-send]`).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('[data-send-gate="S3"]')).toHaveAttribute('data-gate-mark', 'shut')
  await expect(dialog.locator('[data-executor-confirm]')).toBeDisabled()
  await dialog.locator('[data-executor-fix="S3"]').click()
  // The plan's own form, inside the dialog, on the risk % — its live rows say the same S3 ✖, as a warning.
  await expect(dialog.locator('[data-executor-fixing="risk"]')).toBeVisible()
  await expect(dialog.getByLabel('Risk %', { exact: true })).toBeFocused()
  await expect(dialog.locator('[data-plan-gate="S3"]')).toHaveAttribute('data-gate-mark', 'warn')
  await dialog.getByLabel('Risk %', { exact: true }).fill('0.10')
  await expect(dialog.locator('[data-plan-gate="S3"]')).toHaveAttribute('data-gate-mark', 'pass')
  await page.keyboard.press('Control+Enter')
  // Saved as an ordinary edit — one more line of its history — and the dialog never closed: its rows judged again.
  await expect(dialog.locator('[data-send-gate="S3"]')).toHaveAttribute('data-gate-mark', 'pass')
  await expect(dialog.locator('[data-executor-confirm]')).toBeEnabled({ timeout: 30_000 })
  expect(await revisions()).toBe(before + 1)
  await page.getByRole('dialog').locator('[data-executor-confirm]').click()
  await expect(page.locator('[data-executor-status="PLACED"]')).toBeVisible({ timeout: 30_000 })
  // UX-11 item 7 (D-1035): the plan's one primary is «لغو سفارش» now — the send is never offered beside a live order.
  const sent = page.locator(`[data-card-id="${planId}"]`)
  await expect(sent.locator('[data-executor-cancel-state="ready"]')).toBeVisible({ timeout: 30_000 })
  await expect(sent.locator('button[data-executor-send]')).toHaveCount(0)
  // UX-11 item 16 (D-1065): while its order is in MetaTrader the plan breathes — the list's reading, the View's ground.
  await expect(sent.locator('article')).toHaveAttribute('data-ground', 'breathing')
  // UX-11 item 11 (D-1036): the line that says how its time is kept opens the change, on the order's own end; Esc leaves it
  // as it was. The press is the server's two halves, held by `replace.integration.test.ts` — paused, the replay's clock
  // stands, and a change waits for a deals read after the order's end that cannot come.
  await sent.locator('[data-executor-edit]').click()
  const change = page.getByRole('dialog')
  await expect(change.locator('[data-executor-replace-line]')).toBeVisible()
  await expect(change.locator('[data-executor-until]')).toHaveValue(/^\d{2}:\d{2}$/)
  await page.keyboard.press('Escape')
  await expect(change).toHaveCount(0)
  // RISK-FRAME-1 session 2 (D-1209): a second long gold plan now — S10 ✖ names this order, S5 ✖ counts it, «Send» shut.
  await secondLegShut(page, api, accountId, planId, SIM_NEXT_DAY)

  await bar.locator('[data-chip="30"]').click()
  await bar.locator('[data-sim-op="play"]').click()
  await expect(page.locator('[data-executor-status="FILLED"]')).toBeVisible({ timeout: 90_000 })
  await expect.poll(async () => {
    const day = (await (await page.request.get(api(`/api/accounts/${accountId}/days/${SIM_NEXT_DAY}`))).json()) as { cards: { kind: string }[] }
    return day.cards.map((card) => card.kind).filter((which) => which === 'RESULT').length
  }, { timeout: 120_000 }).toBeGreaterThan(0)
  await bar.locator('[data-sim-op="pause"]').click()
  // Filled, it breathes no more: its trade is what it became (D-1065).
  await expect(sent.locator('article')).not.toHaveAttribute('data-ground', 'breathing')

  // «معاملهٔ دستی»: 0.01 lot, no stop, no target — opened at the ask, and recorded as a trade of his hand.
  await bar.locator('[data-sim-manual-open]').click()
  await bar.locator('[data-sim-manual="lots"]').fill('0.01')
  await bar.locator('[data-sim-manual-side="BUY"]').click()
  await expect(bar.locator('[data-sim-manual-said="opened"]')).toContainText(/^Buy 0\.01 at \d+\.\d{2}$/)
  await expect.poll(async () => {
    const day = (await (await page.request.get(api(`/api/accounts/${accountId}/days/${SIM_NEXT_DAY}`))).json()) as { cards: { kind: string }[] }
    return day.cards.map((card) => card.kind).filter((which) => which === 'TRADE').length
  }, { timeout: 60_000 }).toBe(2)
  // UX-13 item 3 (D-1165): the manual Buy's #trade is open in the simulated MetaTrader — while the replay plays, its reads
  // are fresh: the pulse in its chip, the row breathing; the plan's trade, closed whole by the replay, wears neither — the
  // simulator's real guard writes the tickets (D-1164), nothing stubbed.
  const day = (await (await page.request.get(api(`/api/accounts/${accountId}/days/${SIM_NEXT_DAY}`))).json()) as { cards: { id: string; kind: string; settles_card_id: string | null }[] }
  const settled = new Set(day.cards.map((card) => card.settles_card_id)) // only a #result settles a card
  const trades = day.cards.map((card) => [card.kind, card.id] as const).filter(([which]) => which === 'TRADE').map(([, id]) => id)
  const manual = trades.find((id) => !settled.has(id))
  const closed = trades.find((id) => settled.has(id))
  if (manual === undefined || closed === undefined) throw new Error('the day holds the manual trade and the plan’s closed one')
  await bar.locator('[data-sim-op="play"]').click()
  const live = page.locator(`[data-card-id="${manual}"] article`)
  // By its state, so a red says which it saw — the plug ("cannot be told") or no sign at all (the card not on the page).
  const sign = live.locator('[data-card-chip="TRADE"] [data-live-sign]')
  await expect(sign, 'the manual trade’s sign while the replay plays').toHaveAttribute('data-live-sign', 'live', { timeout: 30_000 })
  await expect(sign).toBeVisible()
  await expect(live).toHaveAttribute('data-ground', 'breathing')
  await bar.locator('[data-sim-op="pause"]').click()
  const done = page.locator(`[data-card-id="${closed}"] article`)
  await expect(done.locator('[data-live-sign]')).toHaveCount(0)
  await expect(done).not.toHaveAttribute('data-ground', 'breathing')
})

test('the day’s clock on the simulator’s page: the played time to the minute, as the bar says it, in the simulator’s colour — no second hand (CLOCK-1 C3b, D-1170)', async ({ page }) => {
  await english(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${sim.web}/`)
  const bar = page.locator('[data-sim-bar]')
  await expect(bar).toBeVisible()
  // Paused, so neither clock moves while they are compared: playing at 30× the face, which reads the page's clock once a
  // real second, may trail the bar by up to a second at a minute's turn.
  if ((await bar.getAttribute('data-playing')) === 'true') await bar.locator('[data-sim-op="pause"]').click()
  await expect(bar).toHaveAttribute('data-playing', 'false')
  const clock = page.locator('[data-start-column] [data-day-clock]')
  await expect(clock).toHaveAttribute('data-day-clock', 'played')
  const played = /(\d\d:\d\d)(?!.*\d\d:\d\d)/s.exec((await bar.locator('[data-sim-clock]').textContent()) ?? '')?.[1]
  expect(played, 'the bar says its played time').toBeDefined()
  await expect(clock.locator('[data-clock-face]')).toHaveAttribute('data-clock-time', played ?? '')
  await expect(clock.locator('[data-hand="second"]')).toHaveCount(0)
  await expect(clock.locator('[data-clock-caption]')).toHaveText('Simulator time')
  await expect(clock.locator('[data-hand="minute"]')).toHaveCSS('fill', await tokenColour(page, '--practice'))
})
