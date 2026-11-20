import { expect, test, type Locator, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { pick } from './form-cases.ts'
import { todayAndYesterday } from './journal-api.ts'
import { pressAPlayIfAsked } from './helpers.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **Within, broken, not checked — three appearances, never two** (14f, D-220, D-222).
 *
 * Gold, 4400.00 with a 1.00 stop on $10,000.00, so every figure is checked by hand: the form sizes 1% to 1.00 lot,
 * which risks $100.00 = 1.00%; a 4402.00 target is 2.00 R and 4401.50 is 1.50 R; 2.00 lot is 2.00%.
 *
 * A kept rule wears `--compliance-within`, never `--profit`. "Not checked" wears no tone at all. The warnings
 * themselves are `warnings.spec.ts`' subject and are only glanced at here, to show the three differ.
 */
const HIS_RULES = { risk_pct_max_bp: 100, rr_min_hundredths: 200 }
const dialog = (page: Page) => page.getByRole('dialog')
const box = (page: Page, label: string) => dialog(page).getByLabel(label, { exact: true })
const readout = (page: Page) => dialog(page).locator('[aria-live="polite"]').filter({ hasText: 'R:R' })

async function fill(page: Page, label: string, value: string): Promise<void> {
  await box(page, label).fill(value)
  await box(page, label).press('Tab')
}

async function aPlan(page: Page, rules: typeof HIS_RULES | { risk_pct_max_bp: number | null; rr_min_hundredths: number | null }, name: string, kind: 'PLAN' | 'TRADE' = 'PLAN'): Promise<void> {
  const accountId = await accountByApi(page, name, rules)
  await openDayOf(page, accountId, todayAndYesterday().today)
  await newCardButton(page, kind).click()
  // He picks gold: with two instruments the journal no longer picks one for him (D-273, D-305).
  await pick(page, 'Symbol', 'XAUUSD')
  await fill(page, 'Entry', '4400.00')
  await fill(page, 'Stop', '4399.00')
}

async function token(page: Page, name: string): Promise<string> {
  return page.evaluate((property) => {
    const probe = document.createElement('span')
    probe.style.color = `var(${property})`
    document.body.append(probe)
    const value = getComputedStyle(probe).color
    probe.remove()
    return value
  }, name)
}

async function expectTone(note: Locator, property: 'border-inline-start-color' | 'color', tone: string): Promise<void> {
  await expect(note).toHaveCSS(property, tone)
}

for (const colorScheme of ['dark', 'light'] as const) {
  test.describe(`on the ${colorScheme} theme`, () => {
    test.use({ colorScheme })

    test('a plan inside both rules says so, in the compliance tone and not the colour of profit', async ({ page }) => {
        await aPlan(page, HIS_RULES, `Within ${colorScheme}`)
      await fill(page, 'Target', '4402.00')

      const risk = readout(page).getByText('1.00% of your 1.00% ceiling.', { exact: true })
      const rr = readout(page).getByText('2.00, at your 2.00 floor.', { exact: true })
      await expect(risk).toBeVisible()
      await expect(rr).toBeVisible()

      const tone = await token(page, '--compliance-within')
      expect(tone, 'the compliance tone is not the colour of profit').not.toBe(await token(page, '--profit'))
      await expectTone(risk, 'border-inline-start-color', tone)
      await expectTone(rr, 'border-inline-start-color', tone)

      // Above the floor is said as above it: 4403.00 is 3.00 R.
      await fill(page, 'Target', '4403.00')
      await expect(readout(page).getByText('3.00, above your 2.00 floor.', { exact: true })).toBeVisible()
    })

    test('a plan over each rule keeps its warning, and the warning takes no compliance tone', async ({ page }) => {
        await aPlan(page, HIS_RULES, `Over ${colorScheme}`)
      await fill(page, 'Target', '4401.50')
      await fill(page, 'Volume (lots)', '2.00')

      const rr = readout(page).getByText('Under your 2.00 minimum. Target 4402.00 reaches it.', { exact: true })
      const risk = readout(page).getByText('Over your 1.00% limit. 1.00 lot keeps within it.', { exact: true })
      await expect(rr).toBeVisible()
      await expect(risk).toBeVisible()
      await expect(readout(page)).not.toContainText(/ceiling\.|floor\./)
      const tone = await token(page, '--compliance-within')
      await expect(rr).not.toHaveCSS('border-inline-start-color', tone)
    })

    test('an account with a threshold cleared says the rule is not set, with no tone at all', async ({ page }) => {
        await aPlan(page, { risk_pct_max_bp: null, rr_min_hundredths: 200 }, `Cleared ${colorScheme}`)
      await fill(page, 'Target', '4402.00')

      const unset = readout(page).getByText('No risk ceiling set on this account.', { exact: true })
      await expect(unset).toBeVisible()
      await expect(unset).toHaveCSS('border-inline-start-style', 'none')
      await expect(unset).toHaveCSS('color', await token(page, '--text-secondary'))
      // The rule that is set is still judged.
      await expect(readout(page).getByText('2.00, at your 2.00 floor.', { exact: true })).toBeVisible()
    })

    test('a plan with no target says the R:R was not checked, rather than looking like a pass', async ({ page }) => {
        await aPlan(page, HIS_RULES, `No target ${colorScheme}`)
      // No target is ever offered from the stop (D-835): a plan with no target is one he left empty.
      await fill(page, 'Target', '')

      const unchecked = readout(page).getByText('No target, so no R:R to check.', { exact: true })
      await expect(unchecked).toBeVisible()
      await expect(unchecked).toHaveCSS('border-inline-start-style', 'none')
      await expect(readout(page)).not.toContainText('floor.')
      await expect(readout(page).getByText('1.00% of your 1.00% ceiling.', { exact: true })).toBeVisible()

      // The plan saves with nothing checked — no note is in the way of a save (B1).
      await fill(page, 'Notes', 'No target yet')
      await pressAPlayIfAsked(page) // PLAY-1A (D-992): a #plan saves with a play pressed
      await dialog(page).getByRole('button', { name: 'Add Plan' }).click()
      await expect(dialog(page)).toHaveCount(0)
    })
  })
}

test('a trade inside both rules gets the kept marks, not the plan’s sentences', async ({ page }) => {
  await aPlan(page, HIS_RULES, 'Within trade', 'TRADE')
  await fill(page, 'Target', '4402.00')
  await fill(page, 'Volume (lots)', '1.00')

  const risk = readout(page).getByText('within 1.00% max', { exact: true })
  await expect(risk).toBeVisible()
  await expect(readout(page).getByText('at or above 2.00 min', { exact: true })).toBeVisible()
  await expect(readout(page)).not.toContainText('ceiling.')
  await expectTone(risk, 'color', await token(page, '--compliance-within'))
})

test('an empty plan announces no rule — there is nothing yet to hold to one', async ({ page }) => {
  const accountId = await accountByApi(page, 'Empty plan', { risk_pct_max_bp: null, rr_min_hundredths: null })
  await openDayOf(page, accountId, todayAndYesterday().today)
  await newCardButton(page, 'PLAN').click()
  await expect(readout(page)).toContainText('R:R')
  await expect(readout(page)).not.toContainText(/set on this account|to check|ceiling|floor/)
})

test.describe('in Farsi', () => {
  test.use({
    storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] },
  })

  test('the kept rule and the unchecked one read in Farsi, figures in Latin', async ({ page }) => {
    const accountId = await accountByApi(page, 'Within fa', HIS_RULES)
    await openDayOf(page, accountId, todayAndYesterday().today)
    await newCardButton(page, 'PLAN').click()
    const live = dialog(page).locator('[aria-live="polite"]').filter({ hasText: 'R:R' })
    // Under `fa` the boxes are found by their Farsi labels (`FARSI_COPY_REVIEW.md` §4).
    // He picks gold: with two instruments the journal no longer picks one for him (D-273, D-305).
    await pick(page, 'نماد', 'XAUUSD')
    await dialog(page).getByLabel('قیمت ورود', { exact: true }).fill('4400.00')
    await dialog(page).getByLabel('حد ضرر', { exact: true }).fill('4399.00')
    // He types the target: none is offered from the stop (D-835).
    await dialog(page).getByLabel('حد سود', { exact: true }).fill('4402.00')
    await dialog(page).getByLabel('حد سود', { exact: true }).press('Tab')
    await expect(live).toContainText('2.00، برابر حداقل R:R شما (2.00).')
    await dialog(page).getByLabel('حد سود', { exact: true }).fill('')
    await dialog(page).getByLabel('حد سود', { exact: true }).press('Tab')

    await expect(live).toContainText('1.00% از سقف ریسک شما (1.00%).')
    await expect(live).toContainText('حد سود ندارد، پس R:R بررسی نمی‌شود.')
  })
})
