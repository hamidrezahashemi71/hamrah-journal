import { expect, test, type Locator, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY, type Language } from '../client/app/language.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { brokerDayOfUnix } from '../shared/broker-day.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { apply } from './form-cases.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { dialogClosed, toastOf } from './helpers.ts'
import { todayAndYesterday } from './journal-api.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **«پلن سریع» on screen** (FAST-PLAN-1, D-1213, D-1214) — the owner's journey of 2026-12-17: a plan taken by pasting alone, to the send
 * dialog, whose «Send» stays his. What a step does, the price rule, the rows and the saved columns are held by their unit
 * tests; this spec holds what only a browser shows: the paste that moves on, the focus, the dialog that opens by itself for
 * the new card, the risk slide that opens and clears, the three optional slides filled and passed (D-1229), and the icon on the day's one-row bar.
 *
 * Nothing here can send: the run has no guard and no EA, and the spec counts the requests to the send route — none.
 *
 * Red-proofs, each against this file alone (in the browser): the request never made (no dialog); the plan sent instead.
 */
test.use({ storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }, ...HARNESS_PINS] }] } })

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
type Card = Readonly<Record<string, unknown>> & { readonly id: string }

const slideOf = (page: Page): Locator => page.getByRole('dialog').locator('[data-slide]')
const at = (page: Page, slide: string): Promise<void> => expect(slideOf(page)).toHaveAttribute('data-slide', slide)
const tile = (page: Page, value: string): Locator => slideOf(page).locator(`[data-tile="${value}"]`)
const box = (page: Page): Locator => slideOf(page).locator('input').first()

async function paste(page: Page, text: string): Promise<void> {
  await page.evaluate((value) => navigator.clipboard.writeText(value), text)
  await expect(box(page), 'the box asked for has the focus by itself').toBeFocused()
  await page.keyboard.press('ControlOrMeta+V')
}

async function today(page: Page, name: string, { sends = true, rrMin = null as number | null } = {}): Promise<{ accountId: string; day: string }> {
  const day = todayAndYesterday().today
  const accountId = await accountByApi(page, name, { ...NO_RULES, rr_min_hundredths: rrMin })
  const rules = await page.request.put(`/api/live/accounts/${accountId}/exec-rules`, { data: { executor_enabled: sends ? 1 : 0, plan_lapse_minutes: 60 } })
  expect(rules.status()).toBe(200)
  await openDayOf(page, accountId, day)
  return { accountId, day }
}

async function cardsOf(page: Page, accountId: string, day: string): Promise<readonly Card[]> {
  return ((await (await page.request.get(`/api/accounts/${accountId}/days/${day}`)).json()) as { cards: Card[] }).cards
}

/** Symbol, play as it stands, side — two presses; the entry's box then waits for a paste. */
async function toEntry(page: Page, side: 'LONG' | 'SHORT'): Promise<void> {
  await at(page, 'symbol')
  await tile(page, 'XAUUSD').click()
  await at(page, 'side')
  await expect(slideOf(page).locator('[data-tiles="side"]'), 'no side is chosen for him').toHaveAttribute('data-value', '')
  await tile(page, side).click()
  await at(page, 'entry')
}

test.beforeEach(async ({ context }) => { await context.grantPermissions(['clipboard-read', 'clipboard-write']) })

for (const [width, height, language] of [[1280, 720, 'en'], [1280, 720, 'fa'], [390, 844, 'en'], [390, 844, 'fa']] as const satisfies readonly (readonly [number, number, Language])[]) {
  test(`a whole plan by pasting alone, to the send dialog — ${String(width)} px, ${language}`, async ({ page }, testInfo) => {
    const sent: string[] = []
    page.on('request', (request) => { if (request.method() === 'POST' && /\/api\/executor\/plans\/[^/]+\/send$/.test(request.url())) sent.push(request.url()) })
    await page.setViewportSize({ width, height })
    await page.addInitScript(([key, value]) => { localStorage.setItem(key, value) }, [LANGUAGE_STORAGE_KEY, language] as const)
    const { accountId, day } = await today(page, `Fast ${String(width)} ${language} (${testInfo.project.name})`)

    await page.locator('[data-fast-plan-open]').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('[data-fast-send]')).toBeDisabled()
    await toEntry(page, 'LONG')
    await paste(page, '4150.00')
    await at(page, 'stop')
    await paste(page, '4140.00')
    await at(page, 'target')
    await expect(box(page), 'the 1R target the form works out').toHaveValue('4160.00')
    await expect(slideOf(page).locator('[data-source="AUTO_1R"]')).toBeVisible()
    await expect(slideOf(page).locator('[data-two-r]')).toBeVisible()
    // Both in one frame: the slide is still coming in, and two readings a frame apart are of two places.
    const gap = await slideOf(page).evaluate((slide) => {
      const [auto, two] = ['[data-source="AUTO_1R"]', '[data-two-r]'].map((note) => slide.querySelector(note)?.getBoundingClientRect())
      return auto === undefined || two === undefined ? null : Math.max(two.left - auto.right, auto.left - two.right)
    })
    expect(gap, '«1R» does not run into the 2R price').toBeGreaterThanOrEqual(8)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'nothing runs off the side').toBe(true)
    await paste(page, '4170.00')

    // Nothing fails, so no risk slide: the three he may pass empty, the last press open on them all.
    await at(page, 'cancel')
    await expect(dialog.locator('[data-fast-send]')).toBeEnabled()
    await paste(page, '4180.00')
    await at(page, 'cancel')
    await slideOf(page).locator('[data-plan-cancel-why]').fill('سقف روز')
    await page.keyboard.press('Enter')
    await at(page, 'expiry')
    await paste(page, '23:30')
    await at(page, 'invalidation')
    await expect(box(page)).toBeFocused()
    await box(page).fill('4139.00')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'nor off the tallest slide').toBe(true)
    await page.keyboard.press('Enter')

    // The last one filled: the plan is saved and its send dialog opens by itself — and waits for him.
    await expect(dialog.locator('[data-send-gate]')).toHaveCount(10)
    await expect(dialog.locator('[data-executor-preview]')).toContainText('4150.00')
    await expect(dialog.locator('[data-executor-confirm]'), 'the confirm is his').toBeVisible()
    const cards = await cardsOf(page, accountId, day)
    expect(cards).toHaveLength(1)
    expect(cards[0]).toMatchObject({ kind: 'PLAN', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000 })
    expect(cards[0]).toMatchObject({ structural_cancel_price_scaled: 418_000, structural_cancel_reason: 'سقف روز', plan_expiry_broker_minute: 1410, invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 413_900 })

    // One `Esc`: no tooltip stands open behind the dialog to take it, and the focus goes back to where he began.
    await page.keyboard.press('Escape')
    await dialogClosed(page)
    await expect(page.locator('[data-fast-plan-open]')).toBeFocused()
    await expect(page.locator(`[data-card-id="${String(cards[0]?.id)}"]`), 'closed without sending, the plan stays').toBeVisible()
    expect(sent, 'nothing was sent').toEqual([])
  })
}

test('a figure the symbol cannot hold does not move on and is said; trailing zeros are the same price', async ({ page }, testInfo) => {
  await today(page, `Fast refused (${testInfo.project.name})`)
  await page.locator('[data-fast-plan-open]').click()
  await toEntry(page, 'LONG')
  await paste(page, '4150.505')
  await at(page, 'entry')
  await expect(box(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(slideOf(page)).toContainText('2 decimal places')
  await page.keyboard.press('ControlOrMeta+A')
  await paste(page, '4150.5000')
  await at(page, 'stop')
})

test('a quick expiry is one press: its broker time in the box, and the next slide', async ({ page }, testInfo) => {
  // No MetaTrader in a run, so the clock is answered here — at an offset that makes it past noon at the broker, whenever it runs.
  const now = new Date()
  const clock = { state: 'stored', broker: 'Test', offset_minutes: (12 - now.getUTCHours()) * 60, measured_day: brokerDayOfUnix(Math.floor(now.getTime() / 1000)) }
  await page.route(/\/api\/accounts\/([^/]+)\/clock-notice/, async (route) => {
    const accountId = /accounts\/([^/]+)\//.exec(route.request().url())?.[1]
    await route.fulfill({ json: { changes: [], clock: { account_id: accountId, ...clock } } })
  })
  await today(page, `Fast expiry (${testInfo.project.name})`)
  await page.locator('[data-fast-plan-open]').click()
  await toEntry(page, 'LONG')
  await paste(page, '4150.00')
  await paste(page, '4140.00')
  await paste(page, '4170.00')
  await at(page, 'cancel')
  await page.keyboard.press('Enter')
  await at(page, 'expiry')
  const tiles = slideOf(page).locator('[data-tiles="expiry"] [data-tile]')
  await expect(tiles).toHaveCount(4)
  const chosen = await tiles.nth(1).getAttribute('data-tile')
  expect(chosen).toMatch(/^1[34]:\d[05]$/)
  await tiles.nth(1).click()
  await at(page, 'invalidation')
  await page.getByRole('dialog').locator('[data-fast-previous]').click()
  await expect(box(page)).toHaveValue(chosen ?? '')
  await expect(tiles.nth(1)).toHaveAttribute('aria-checked', 'true')
})

test('only what fails opens the risk block, its row turns to a tick there, and the press then saves', async ({ page }, testInfo) => {
  const { accountId, day } = await today(page, `Fast risk (${testInfo.project.name})`)
  await page.locator('[data-fast-plan-open]').click()
  await toEntry(page, 'LONG')
  await paste(page, '4150.00')
  await paste(page, '4030.00') // $120 a hundredth of a lot, over the 1 % there is: no size can be worked out
  await paste(page, '4300.00')
  await at(page, 'risk')
  const rows = slideOf(page).locator('[data-plan-gate]')
  await expect(rows, 'only the row that fails').toHaveCount(1)
  await expect(rows.first()).toHaveAttribute('data-plan-gate', 'S1')
  await expect(rows.first()).toHaveAttribute('data-gate-mark', 'warn')
  expect(await cardsOf(page, accountId, day), 'nothing is saved yet').toHaveLength(0)

  await expect(box(page)).toBeFocused()
  await box(page).fill('2.00')
  await expect(rows.first(), 'the same row, fixed, in its place').toHaveAttribute('data-gate-mark', 'pass')
  await expect(rows).toHaveCount(1)
  const send = page.getByRole('dialog').locator('[data-fast-send]')
  await expect(send, 'shut until the first optional slide').toBeDisabled()
  await page.getByRole('dialog').locator('[data-fast-next]').click()
  await at(page, 'cancel')
  await send.click()
  await expect(page.getByRole('dialog').locator('[data-send-gate]')).toHaveCount(10)
  expect((await cardsOf(page, accountId, day))[0]).toMatchObject({ volume_lots_hundredths: 1, risk_pct_bp: 200 })
})

test('the card is the main form’s card, column for column — and with the switch off the last press only saves', async ({ page }, testInfo) => {
  const { accountId, day } = await today(page, `Fast equal (${testInfo.project.name})`, { sends: false })
  await page.locator('body').press('f')
  await toEntry(page, 'SHORT')
  await paste(page, '4150.00')
  await paste(page, '4156.00')
  await at(page, 'target')
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('4138.00')
  await expect(page.getByRole('dialog').locator('[data-fast-send]')).toHaveText('Add Plan')
  // Enter alone from here: the three passed empty, then the last press, which it brings him to and does not make for him.
  for (const slide of ['cancel', 'expiry', 'invalidation']) {
    await page.keyboard.press('Enter')
    await at(page, slide)
    await expect(box(page)).toBeFocused()
  }
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog').locator('[data-fast-send]')).toBeFocused()
  expect(await cardsOf(page, accountId, day), 'nothing is saved yet').toHaveLength(0)
  await page.keyboard.press('Enter')
  await dialogClosed(page)
  await expect(toastOf(page, 'fast-plan-send')).toHaveCount(0)

  await newCardButton(page, 'PLAN').click()
  for (const step of [
    { label: 'Symbol', select: 'XAUUSD' }, { label: 'Direction', select: 'SHORT' },
    { label: 'Entry', fill: '4150.00' }, { label: 'Stop', fill: '4156.00' }, { label: 'Target', fill: '4138.00' },
  ]) await apply(page, step)
  await page.getByRole('dialog').getByRole('button', { name: 'Add Plan' }).click()
  await dialogClosed(page)

  const own = ['id', 'ref', 'sort_index', 'occurred_at', 'created_at', 'updated_at', 'revision']
  const facts = (await cardsOf(page, accountId, day)).map((card) => Object.fromEntries(Object.entries(card).filter(([column]) => !own.includes(column))))
  expect(facts).toHaveLength(2)
  expect(facts[0]).toEqual(facts[1])
})

test('paused, the way in is shut and says why; the key opens nothing', async ({ page }, testInfo) => {
  const { accountId } = await today(page, `Fast paused (${testInfo.project.name})`)
  await page.locator('[data-day-pause]').click()
  await page.locator('[data-day-pause-menu] [data-day-pause-choice="resumed"]').click()
  await expect(page.locator('[data-day-pause-menu]')).toHaveCount(0)
  const icon = page.locator('[data-fast-plan-open]')
  await expect(icon).toHaveAttribute('aria-disabled', 'true')
  await page.locator('body').press('f')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await cardsOf(page, accountId, todayAndYesterday().today)).toHaveLength(0)
})
