import { expect, test, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { AFTER_RESULT_ASK_PIN_KEY, SET_ASIDE_KEY } from '../client/features/after-result/setAside.ts'
import type { AfterResultFact } from '../shared/schemas/after-result.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { todayAndYesterday } from './journal-api.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **HOUG-1 — the dialog after a result, as he meets it** (D-1024; the owner's Q1 of 2026-11-19). A user journey and a
 * geometry, so a spec (CLAUDE.md rule 13): it opens BY ITSELF — the one dialog that does (DS S5's exception); a digit
 * answers; Esc then Enter closes it, through the warning that names what is left; a reload does not open it again the
 * same day; at 390 px nothing scrolls sideways. Its logic — the queue, never over another dialog, the counters, the
 * strip's reopen — is the unit tier's (`flow.test.ts`, `after-result-render.test.ts`, scope-warden's cut).
 *
 * In a browser without HOUG-1's pin (`harness-pins.ts`), the other pins kept. The pending read is answered by the spec
 * — a closing result needs MetaTrader's sync, which a spec cannot drive — and the mood's write is the real one.
 *
 * Red-proof, against this file alone: `opensByItself` made to answer false — "opens by itself" red.
 */
const PINS = HARNESS_PINS.filter((pin) => pin.name !== AFTER_RESULT_ASK_PIN_KEY)
test.use({ storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }, ...PINS] }] } })

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

const closing = (day: string): AfterResultFact => ({
  result_card_id: '00000000-0000-4000-8000-0000000c1051', trade_card_id: '00000000-0000-4000-8000-0000000c7a0e', day,
  closed_at: `${day}T10:00:00+03:30`, symbol: 'XAUUSD', direction: 'LONG', setup_id: null,
  mood: null, adherence: null, trigger: null, trigger_asked: true, plan_card_id: null,
  legs: [{ trade_card_id: '00000000-0000-4000-8000-0000000c7a0e', volume_lots_hundredths: 10, closed_at: `${day}T10:00:00+03:30`, adherence: null, trigger: null }],
})

/**
 * **His 2026-11-23** (UX-12 item 8, D-1094): one plan's two targets, legs 1 (0.08) and 2 (0.09) of one pyramid, closed
 * five seconds apart — one result naming both legs.
 */
const LEG_2 = '00000000-0000-4000-8000-0000000c7a0f'
const twoTargets = (day: string): AfterResultFact => ({
  ...closing(day), closed_at: `${day}T14:39:11+03:30`, plan_card_id: '00000000-0000-4000-8000-0000000c9a00',
  legs: [
    { trade_card_id: '00000000-0000-4000-8000-0000000c7a0e', volume_lots_hundredths: 8, closed_at: `${day}T14:39:06+03:30`, adherence: null, trigger: null },
    { trade_card_id: LEG_2, volume_lots_hundredths: 9, closed_at: `${day}T14:39:11+03:30`, adherence: null, trigger: null },
  ],
})

/** Today's pending, as the server would answer once the sync wrote a closing result. */
async function answerPending(page: Page, accountId: string, day: string, fact: (day: string) => AfterResultFact = closing): Promise<void> {
  await page.route(`**/api/after-result/accounts/${accountId}/pending`, (route: Route) => route.fulfill({ json: { day, results: [fact(day)] } }))
}

const dialog = (page: Page) => page.locator('dialog[open]', { has: page.locator('[data-after-result]') })

test('opens by itself after a closing result; a digit answers; Esc then Enter closes it; a reload does not open it again', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `After a result (${testInfo.project.name})`, NO_RULES)
  await answerPending(page, accountId, today)
  await openDayOf(page, accountId, today)

  await expect(dialog(page)).toContainText('Result 1 of 1 · Question 1 of 3')
  await expect(dialog(page)).toContainText('How are you now?')
  await page.keyboard.press('1') // CALM — the mood's own write, a row at this minute
  await expect(dialog(page).locator('[data-after-result-question="adherence"]')).toBeVisible()

  await page.keyboard.press('Escape')
  const warning = dialog(page).locator('[data-after-result="warning"]')
  await expect(warning).toContainText('Left unanswered:')
  await expect(warning.locator('[data-after-result-unanswered]')).toHaveText(['as planned', 'what brought me in'])
  await expect(dialog(page).locator('[data-after-result-close]')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  expect(await page.evaluate((key) => window.localStorage.getItem(key), SET_ASIDE_KEY)).toContain('0000000c1051')

  const read = page.waitForResponse((response) => response.url().includes('/api/after-result/accounts/'))
  await page.reload()
  await read
  await expect(newCardButton(page, 'PLAN')).toBeEnabled()
  await expect(dialog(page)).toHaveCount(0)
})

test('at 390 px the dialog fits — nothing scrolls sideways', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 800 })
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `After a result 390 (${testInfo.project.name})`, NO_RULES)
  await answerPending(page, accountId, today)
  await openDayOf(page, accountId, today)
  await expect(dialog(page)).toBeVisible()
  await page.keyboard.press('Escape') // the warning: the longest words the dialog draws
  await expect(dialog(page).locator('[data-after-result="warning"]')).toBeVisible()
  const box = await dialog(page).boundingBox()
  expect(box === null ? null : box.x >= 0 && box.x + box.width <= 390, 'the dialog inside the window').toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no sideways scroll').toBe(true)
})

/**
 * **Trades that close together are answered once — the answer sent for every one of them** (UX-12 item 8, his note
 * #N-86QQX item 12; D-1094). The screen names both trades, each with its close and its lots; one press of «طبق پلن؟»
 * sends ONE request naming both legs (the server writes them all or none — `after-result.integration.test.ts`); «Answer
 * each separately» asks the next question of each leg on its own. The writes are answered by the spec: these trades
 * exist only in the pending read it answers.
 */
test('two legs closed together: one screen names both, one answer goes to both, and «Answer each separately» splits them', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `After a result, two legs (${testInfo.project.name})`, NO_RULES)
  await answerPending(page, accountId, today, twoTargets)
  const sent: unknown[] = []
  await page.route('**/api/cards/*/adherence', async (route: Route) => {
    sent.push({ url: new URL(route.request().url()).pathname, body: route.request().postDataJSON() as unknown })
    await route.fulfill({ json: { card_id: '00000000-0000-4000-8000-0000000c7a0e', plan_adherence: 'YES' } })
  })
  await openDayOf(page, accountId, today)

  await expect(dialog(page)).toContainText('Result 1 of 1 · Question 1 of 3')
  const group = dialog(page).locator('[data-after-result-group]')
  await expect(group).toHaveAttribute('data-after-result-group', '2')
  await expect(group).toContainText('2 trades')
  await expect(group).toContainText('14:39:06 0.08')
  await expect(group).toContainText('14:39:11 0.09')
  await page.keyboard.press('1') // the mood — the day's, once

  await expect(dialog(page).locator('[data-after-result-question="adherence"]')).toBeVisible()
  await page.keyboard.press('1') // «As planned?» — Yes
  await expect(dialog(page).locator('[data-after-result-question="trigger"]')).toBeVisible()
  expect(sent).toEqual([{ url: '/api/cards/00000000-0000-4000-8000-0000000c7a0e/adherence', body: { plan_adherence: 'YES', together: [LEG_2] } }])

  await dialog(page).locator('[data-after-result-split]').click()
  await expect(dialog(page)).toContainText('Result 1 of 2')
  await expect(dialog(page).locator('[data-after-result-group]')).toHaveCount(0)
})
