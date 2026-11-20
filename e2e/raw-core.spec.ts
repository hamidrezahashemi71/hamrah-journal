import { expect, test } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { dialogClosed, pressAPlayIfAsked } from './helpers.ts'
import { kindRow, newCardButton } from './kind-row.ts'
import { RAW_WEB, startRawCore, type RawCore } from './raw-core-harness.ts'

/**
 * **Raw core** (MOD-0, D-1056; `specs\HAMRAH_MODULES_SPEC_v0.1.md` §5 C17: "a journal with every module off and no pack
 * boots and passes a smoke e2e"). An empty journal of its own — no setup, no lesson, no MetaTrader, no key, no token
 * (`raw-core-harness.ts` says what is off and how) — is opened as a first-time user meets it: the app asks for an
 * account, takes one, takes a #note and a #plan, and «آمار» says it has nothing yet.
 *
 * In English (O4: core's language; the app's own default stays Farsi until `lang-fa` is cut), with the suite's pins,
 * on the raw journal's own origin. One journal per shard, so it runs once, in the default project — `e2e-rtl` ignores
 * this file (`playwright.config.ts`).
 */
test.use({
  baseURL: RAW_WEB,
  storageState: { cookies: [], origins: [{ origin: RAW_WEB, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }, ...HARNESS_PINS] }] },
})
test.describe.configure({ mode: 'serial' })

let raw: RawCore
test.beforeAll(async () => {
  test.setTimeout(120_000)
  raw = await startRawCore()
})
test.afterAll(async () => { await raw.stop() })

test('a journal with every module off and no pack opens, takes an account, a #note and a #plan, and «آمار» is empty', async ({ page }) => {
  test.setTimeout(120_000)
  // No setup but the app's own «بدون پلی» row, and no lesson: nothing of his style came with the migrations.
  const setups = (await (await page.request.get('/api/setups')).json()) as { id: string }[]
  expect(setups.map((setup) => setup.id)).toEqual(['NONE'])
  expect(await (await page.request.get('/api/lessons')).json()).toEqual({ lessons: [] })

  // The first screen asks for an account, and takes one through its form.
  await page.goto('/')
  await expect(page.getByText('Start with an account', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Create an account', exact: true }).click()
  await page.getByLabel('Name').fill('Raw core')
  await page.getByLabel('Broker').fill('A broker')
  await page.getByLabel('Starting balance').fill('10000.00')
  await page.getByRole('button', { name: /^Create/ }).click()
  await expect(newCardButton(page, 'NOTE')).toBeEnabled()

  await newCardButton(page, 'NOTE').click()
  await page.getByRole('dialog').getByLabel('Note', { exact: true }).fill('First day in a raw journal')
  await page.getByRole('dialog').getByRole('button', { name: 'Add Note' }).click()
  await dialogClosed(page)
  await expect(kindRow(page, 'NOTE')).toHaveCount(1)

  // A #plan in words. No side or price can be given: an account's instruments are defined only by its terminal, and a
  // raw install has none — the form says so and offers the checklist rather than guessing one (D-1056).
  await newCardButton(page, 'PLAN').click()
  await page.getByRole('dialog').getByLabel('Notes', { exact: true }).fill('Wait for the pullback')
  await expect(page.getByRole('dialog')).toContainText('This account’s symbol is not registered yet')
  await pressAPlayIfAsked(page) // the one chip a raw journal offers: the app's own «بدون پلی» row (D-992)
  await page.getByRole('dialog').getByRole('button', { name: 'Add Plan' }).click()
  await dialogClosed(page)
  await expect(kindRow(page, 'PLAN')).toHaveCount(1)

  await page.getByRole('navigation', { name: 'Journal navigation' }).getByRole('link', { name: 'Statistics', exact: true }).click()
  await expect(page.getByText('No trade in this range — widen the range, or record a trade first.', { exact: true })).toBeVisible()
})
