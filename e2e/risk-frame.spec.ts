import { expect, test, type Page } from '@playwright/test'

import { pick } from './form-cases.ts'
import { openADay, openSettings, saveSettings } from './helpers.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **His risk frame, from Settings to the plan form** (RISK-FRAME-1, D-1207; the plan's §2.2 and §2.7) — a journey across
 * the journal's pages and its server: typed in Settings → «حساب» → «ریسک هر نماد», saved by the category's one «ذخیره»,
 * read by a new plan when it opens on the symbol, «پیش‌فرض نماد» under the box (P2). Both ways: a symbol without a frame
 * starts at 1.00 % with no label, and back again. Test figures, not his (C14): a $10,000.00 account, its limit 2.00 %.
 *
 * The transitions themselves (a symbol picked, another after `reset`, a late account, a saved plan's own percent) are
 * `defaultRisk.test.ts`'s; this spec holds only that the pieces meet in the browser. Both projects run it, [e2e-rtl] right to
 * left too, in English text; the label's Farsi is `riskDefaultNote.test.ts`'s static markup. S3's symbol row in the send
 * dialog needs the guard judging, so it is `sim.spec.ts`' (`sim-second-leg.ts`, RISK-FRAME-1 session 2).
 */
const dialog = (page: Page) => page.getByRole('dialog')
const riskPct = (page: Page) => dialog(page).getByLabel('Risk %', { exact: true })
const label = (page: Page) => dialog(page).locator('[data-source="symbol-default"]')

test('a frame typed in Settings is where a new plan on the symbol starts, said under the box; a symbol without one starts at 1.00 %', async ({ page }) => {
  await openADay(page, 'Risk frame')
  const day = page.url()
  const [, accountId = ''] = /accounts\/([^/]+)\//.exec(day) ?? []
  expect((await page.request.patch(`/api/accounts/${accountId}`, { data: { risk_pct_max_bp: 200 } })).ok(), 'the account’s limit was saved').toBe(true)
  const symbols = ((await (await page.request.get(`/api/accounts/${accountId}/instruments`)).json()) as { symbol: string }[]).map((one) => one.symbol)
  const other = symbols.find((symbol) => symbol !== 'XAUUSD')
  expect(symbols, 'the account has gold and another symbol to compare it with').toContain('XAUUSD')
  if (other === undefined) throw new Error('the e2e account defines one symbol only')

  await openSettings(page, 'account', accountId)
  const gold = page.locator('[data-symbol-risk-row="XAUUSD"]')
  await expect(gold.locator('[data-symbol-risk="perTrade"]')).toHaveAttribute('placeholder', '2.00')
  await gold.locator('[data-symbol-risk="perTrade"]').fill('0.50')
  await gold.locator('[data-symbol-risk="dayCap"]').fill('1.50')
  await saveSettings(page, 'account')
  const saved = (await (await page.request.get(`/api/accounts/${accountId}/instruments`)).json()) as { symbol: string; risk_per_trade_bp: number | null; day_loss_max_bp: number | null }[]
  expect(saved.find((one) => one.symbol === 'XAUUSD')).toMatchObject({ risk_per_trade_bp: 50, day_loss_max_bp: 150 })
  expect(saved.find((one) => one.symbol === other)).toMatchObject({ risk_per_trade_bp: null, day_loss_max_bp: null })

  await page.goto(day)
  await expect(newCardButton(page, 'PLAN')).toBeEnabled()
  await newCardButton(page, 'PLAN').click()
  await pick(page, 'Symbol', 'XAUUSD')
  await expect(riskPct(page)).toHaveValue('0.50')
  await expect(label(page)).toHaveText('Symbol default')

  await pick(page, 'Symbol', other)
  await expect(riskPct(page)).toHaveValue('1.00')
  await expect(label(page)).toHaveCount(0)

  await pick(page, 'Symbol', 'XAUUSD')
  await expect(riskPct(page)).toHaveValue('0.50')
  await expect(label(page)).toHaveText('Symbol default')

  // A percent he types is his: the label goes, and nothing moves it back.
  await riskPct(page).fill('0.40')
  await riskPct(page).press('Tab')
  await expect(label(page)).toHaveCount(0)
  await expect(riskPct(page)).toHaveValue('0.40')
})
