import { expect, test, type Locator, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import type { Card } from '../shared/schemas/card.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { dialogClosed, unfoldAll } from './helpers.ts'
import { goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **A `#trade` says which leg of a pyramid it is, and he can correct it in its form** (5L-B2; Addendum B §7).
 *
 * Nothing is stubbed. The two trades are real rows written through the app's own create route, holding what a day sync
 * would have proposed for them — "Leg Alpha" filled from deal 900000001, the first leg of the pyramid it began, and
 * "Leg Bravo" from 900000002, that pyramid's second. That the sync proposes exactly this from the deals is
 * `shared/day-sync/propose.test.ts`'s and `day-sync.integration.test.ts`'s; what this proves is the card, the form and
 * the row the form leaves behind.
 */
type StorageState = Exclude<Parameters<typeof test.use>[0]['storageState'], string | undefined>
const FARSI: StorageState = { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] }
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const rowOf = (page: Page, text: string): Locator => page.locator('ol > li').filter({ hasText: text })

async function twoLegs(page: Page, name: string): Promise<{ accountId: string; today: string; add: string }> {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, name, NO_RULES)
  const position = { ...goldPlan(accountId, today, 438_941, 2), kind: 'TRADE' as const, entry_price_scaled: 439_412, target_price_scaled: 440_354 }
  await postCard(page, { ...position, body: 'Leg Alpha', mt5_ticket: 'DEAL:900000001', pyramid_id: 'DEAL:900000001', leg_index: 1 })
  const add = await postCard(page, { ...position, body: 'Leg Bravo', mt5_ticket: 'DEAL:900000002', pyramid_id: 'DEAL:900000001', leg_index: 2 })
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  return { accountId, today, add: add.id }
}

const stored = async (page: Page, accountId: string, day: string, id: string): Promise<Pick<Card, 'pyramid_id' | 'leg_index' | 'mt5_ticket'>> => {
  const read = (await (await page.request.get(`/api/accounts/${accountId}/days/${day}`)).json()) as { cards: Card[] }
  const card = read.cards.find((one) => one.id === id)
  if (card === undefined) throw new Error('the card is not on its day')
  return { pyramid_id: card.pyramid_id, leg_index: card.leg_index, mt5_ticket: card.mt5_ticket }
}

async function saveTheForm(page: Page): Promise<void> {
  await page.keyboard.press('Control+Enter')
  await dialogClosed(page)
}

test('an add says which leg it is on its card; a first leg says nothing', async ({ page }) => {
  await twoLegs(page, 'Pyramid card')
  await expect(rowOf(page, 'Leg Bravo').locator('[data-pyramid-line]')).toHaveText('Pyramid · leg 2')
  await expect(rowOf(page, 'Leg Alpha').locator('[data-pyramid-line]')).toHaveCount(0)
})

test('the form shows the sync’s proposal and lets him correct it: its own pyramid, another’s, or none', async ({ page }) => {
  const { accountId, today, add } = await twoLegs(page, 'Pyramid form')

  await rowOf(page, 'Leg Bravo').getByRole('button', { name: 'Edit' }).click()
  const form = page.getByRole('dialog')
  const pyramid = form.getByLabel('Pyramid')
  const leg = form.getByLabel('Leg', { exact: true })
  await expect(pyramid).toHaveValue('DEAL:900000001')
  await expect(pyramid.locator('option:checked')).toContainText('The pyramid of the trade at')
  await expect(leg).toHaveValue('2')

  // Not an add after all: this trade begins a pyramid of its own, and the leg box follows.
  await pyramid.selectOption({ label: 'This trade begins it' })
  await expect(leg).toHaveValue('1')
  await saveTheForm(page)
  expect(await stored(page, accountId, today, add)).toEqual({ pyramid_id: 'DEAL:900000002', leg_index: 1, mt5_ticket: 'DEAL:900000002' })
  await expect(rowOf(page, 'Leg Bravo').locator('[data-pyramid-line]')).toHaveCount(0)

  // Back into the first trade's pyramid, as its third leg this time: the number is his.
  await rowOf(page, 'Leg Bravo').getByRole('button', { name: 'Edit' }).click()
  await form.getByLabel('Pyramid').selectOption('DEAL:900000001')
  await expect(form.getByLabel('Leg', { exact: true })).toHaveValue('2')
  await form.getByLabel('Leg', { exact: true }).fill('3')
  await saveTheForm(page)
  expect(await stored(page, accountId, today, add)).toEqual({ pyramid_id: 'DEAL:900000001', leg_index: 3, mt5_ticket: 'DEAL:900000002' })
  await expect(rowOf(page, 'Leg Bravo').locator('[data-pyramid-line]')).toHaveText('Pyramid · leg 3')

  // And out of every pyramid: both columns empty together, and the leg box gone.
  await rowOf(page, 'Leg Bravo').getByRole('button', { name: 'Edit' }).click()
  await form.getByLabel('Pyramid').selectOption('')
  await expect(form.getByLabel('Leg', { exact: true })).toHaveCount(0)
  await saveTheForm(page)
  expect(await stored(page, accountId, today, add)).toEqual({ pyramid_id: null, leg_index: null, mt5_ticket: 'DEAL:900000002' })
})

test('a leg box that does not hold a leg number refuses the save beside itself, and keeps what was typed', async ({ page }) => {
  const { accountId, today, add } = await twoLegs(page, 'Pyramid refusal')
  const patches: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'PATCH') patches.push(request.url())
  })

  await rowOf(page, 'Leg Bravo').getByRole('button', { name: 'Edit' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('Leg', { exact: true }).fill('0')
  await page.keyboard.press('Control+Enter')
  await expect(form.getByText('Enter a whole leg number from 1 to 99, like 2.')).toBeVisible()
  await expect(form.getByLabel('Leg', { exact: true })).toHaveValue('0')
  expect(patches).toEqual([])
  expect(await stored(page, accountId, today, add)).toMatchObject({ pyramid_id: 'DEAL:900000001', leg_index: 2 })
})

test.describe('in Farsi', () => {
  test.use({ storageState: FARSI })

  test('the leg line and the form’s two boxes read in Farsi with his words', async ({ page }) => {
    await twoLegs(page, 'Pyramid fa')
    const line = rowOf(page, 'Leg Bravo').locator('[data-pyramid-line]')
    await expect(line).toContainText('پیرامید · پلهٔ')
    await expect(line.locator('bdi')).toHaveText(['2'])

    await rowOf(page, 'Leg Bravo').getByRole('button', { name: 'ویرایش' }).click()
    const form = page.getByRole('dialog')
    await expect(form.locator('[data-pyramid]')).toHaveValue('DEAL:900000001')
    await expect(form.locator('[data-pyramid] option').nth(1)).toHaveText('این معامله شروع آن است')
    await expect(form.locator('[data-pyramid-leg]')).toHaveValue('2')
    await expect(form.getByText('1 یعنی پلهٔ اول، 2 یعنی اولین افزایش حجم.')).toBeVisible()
  })
})
