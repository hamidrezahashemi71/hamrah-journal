import { expect, test, type Page } from '@playwright/test'

import { pick } from './form-cases.ts'
import { dialogClosed, openADay, pressAPlayIfAsked, unfoldAll } from './helpers.ts'

/**
 * **The warnings, in the browser** (D-140): beside the number, as he types, and never in the way of a save.
 *
 * `PROMPT_DAY11E.md`'s "done means": a plan whose R:R is below 2 says so, beside the R:R, while he can
 * still change it — and saves anyway if he wants it to. A trade gets a mark, not advice. An account with
 * no rules says nothing.
 *
 * Gold, 4400.00 with a 1.00 stop on a $10,000.00 account, so every figure below is checked by hand:
 * a 1.50 target is 1.50 R and 2R is 4402.00; 2.00 lot risks $200.00 = 2.00%, and 1% sizes 1.00 lot.
 */

const dialog = (page: Page) => page.getByRole('dialog')
const box = (page: Page, label: string) => dialog(page).getByLabel(label, { exact: true })
const readout = (page: Page) => dialog(page).locator('[aria-live="polite"]').filter({ hasText: 'R:R' })

async function fill(page: Page, label: string, value: string): Promise<void> {
  await box(page, label).fill(value)
  await box(page, label).press('Tab')
}

/** A fresh day on an account holding his rules — set through the API the dialog itself writes to. */
async function openADayWithRules(page: Page, name: string): Promise<string> {
  await openADay(page, name)
  const [, accountId] = /accounts\/([^/]+)\//.exec(page.url()) ?? []
  const response = await page.request.patch(`/api/accounts/${String(accountId)}`, {
    data: { risk_pct_max_bp: 100, rr_min_hundredths: 200 },
  })
  expect(response.ok(), 'the rules were saved on the account').toBe(true)
  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5: this spec reads what is inside a card
  await expect(page.getByRole('button', { name: '#plan' })).toBeEnabled()
  return String(accountId)
}

async function aPosition(page: Page, target: string): Promise<void> {
  // He picks gold: with two instruments the journal no longer picks one for him (D-273, D-305).
  await pick(page, 'Symbol', 'XAUUSD')
  await fill(page, 'Entry', '4400.00')
  await fill(page, 'Stop', '4399.00')
  await fill(page, 'Target', target)
}

test('a plan under his R:R says so beside the R:R, clears at 2R, and saves anyway', async ({ page }) => {
  await openADayWithRules(page, 'Warnings plan')
  await page.getByRole('button', { name: '#plan' }).click()
  await fill(page, 'Notes', 'زیر ۲R ولی می‌گیرم')
  await aPosition(page, '4401.50')

  await expect(readout(page)).toContainText('1.50')
  await expect(readout(page)).toContainText('Under your 2.00 minimum. Target 4402.00 reaches it.')

  // Moving the target to 2R is the fix the note names — and the note goes.
  await fill(page, 'Target', '4402.00')
  await expect(readout(page)).not.toContainText('Under your')

  // Sized at 1% there is nothing to say about risk; a hand-typed 2.00 lot is 2.00%.
  await expect(readout(page)).not.toContainText('Over your')
  await fill(page, 'Volume (lots)', '2.00')
  await expect(readout(page)).toContainText('Over your 1.00% limit. 1.00 lot keeps within it.')

  // Back under 2R, and saved regardless: the journal records what he did (B1).
  await fill(page, 'Target', '4401.50')
  await expect(readout(page)).toContainText('Under your 2.00 minimum.')
  // The plan form's live S2 row says the same, as a warning — and the save below goes through it (PLAN-2, D-769).
  await expect(dialog(page).locator('[data-plan-gate="S2"]')).toHaveAttribute('data-gate-mark', 'warn')
  await pressAPlayIfAsked(page) // PLAY-1A (D-992): a #plan saves with a play pressed
  await dialog(page).getByRole('button', { name: 'Add Plan' }).click()
  await dialogClosed(page)
  await expect(page.locator('ol > li').filter({ hasText: '#plan' })).toContainText('R:R1.50')
})

test('a trade gets a mark, not advice', async ({ page }) => {
  await openADayWithRules(page, 'Warnings trade')
  await page.getByRole('button', { name: '#trade' }).click()
  await aPosition(page, '4401.50')
  await fill(page, 'Volume (lots)', '2.00')

  await expect(readout(page)).toContainText('under 2.00 min')
  await expect(readout(page)).toContainText('over 1.00% max')
  await expect(readout(page)).not.toContainText('Under your')
  await expect(readout(page)).not.toContainText('Over your')
})

test('an account with no rules says nothing', async ({ page }) => {
  await openADay(page, 'Warnings none')
  await page.getByRole('button', { name: '#plan' }).click()
  await aPosition(page, '4401.50')
  await fill(page, 'Volume (lots)', '2.00')

  await expect(readout(page)).toContainText('1.50')
  await expect(readout(page)).not.toContainText(/minimum|limit/)
})
