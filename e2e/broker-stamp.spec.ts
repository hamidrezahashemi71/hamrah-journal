import { expect, test, type Locator, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { unfoldAll } from './helpers.ts'
import { goldPlan, postCard, todayAndYesterday } from './journal-api.ts'
import { kindRow } from './kind-row.ts'

/**
 * **The broker's stamp stays in the time column, under the time** (day 23B-1b; seen live on 2026-10-06's folded
 * `#trade` cards, dark and Farsi: «ساعت بروکر 11:35:33» drawn across «خرید XAUUSD 0.01»).
 *
 * The column is 3.5rem, and the stamp was one unbreakable line, so it ran out of the column — leftward in RTL — into
 * the summary beside it. Nothing clipped it, which is why only geometry can see it: every text assertion passed.
 *
 * Measured on the **glyphs** (`Range.getClientRects`), one box per laid-out line, because an element's own box keeps
 * the column's width while its text overflows it. Held: every line of the stamp lies inside the time column, below
 * the time, and meets neither the folded summary nor the header. English in each project (so LTR and RTL), Farsi,
 * dark and light; folded, where it was seen, and open.
 */

interface Box { x: number; y: number; width: number; height: number }

type StorageState = Exclude<Parameters<typeof test.use>[0]['storageState'], string | undefined>

const intersects = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** One box per line the stamp's text is laid out on. */
async function glyphLines(stamp: Locator): Promise<Box[]> {
  return stamp.evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    return [...range.getClientRects()]
      .filter((rect) => rect.width > 0 && rect.height > 0)
      .map(({ x, y, width, height }) => ({ x, y, width, height }))
  })
}

async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox()
  expect(box, 'the element is laid out').not.toBeNull()
  return box ?? { x: 0, y: 0, width: 0, height: 0 }
}

async function expectStampInItsColumn(page: Page, folded: boolean): Promise<void> {
  const row = kindRow(page, 'TRADE')
  for (const card of await row.all()) {
    const stamp = card.locator('[data-broker-clock]')
    await expect(stamp).toBeVisible()
    const column = await boxOf(card.locator('article > div').first())
    const time = await boxOf(card.locator('time'))
    const header = await boxOf(card.locator('article > div').nth(1).locator('> div').first())
    const summary = folded ? await boxOf(card.locator('p', { hasText: 'XAUUSD' })) : null

    const lines = await glyphLines(stamp)
    expect(lines.length, 'the stamp is laid out').toBeGreaterThan(0)
    for (const line of lines) {
      const at = JSON.stringify(line)
      expect(line.x, `${at} starts inside the time column ${JSON.stringify(column)}`).toBeGreaterThanOrEqual(column.x - 0.5)
      expect(line.x + line.width, `${at} ends inside the time column ${JSON.stringify(column)}`).toBeLessThanOrEqual(
        column.x + column.width + 0.5,
      )
      expect(line.y, `${at} sits under the time ${JSON.stringify(time)}`).toBeGreaterThanOrEqual(time.y + time.height - 0.5)
      expect(intersects(line, header), `${at} meets the header ${JSON.stringify(header)}`).toBe(false)
      if (summary !== null) expect(intersects(line, summary), `${at} meets the summary ${JSON.stringify(summary)}`).toBe(false)
    }
  }
}

/** Two `#trade` cards: one stamped on the card's own day (time only), one the day before (date and time). */
async function twoStampedTrades(page: Page, name: string): Promise<void> {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, name, { risk_pct_max_bp: null, rr_min_hundredths: null })
  const trade = { ...goldPlan(accountId, today, 439_000, 1), kind: 'TRADE' as const }
  await postCard(page, { ...trade, mt5_broker_time: `${today}T11:35:33` })
  await postCard(page, { ...trade, mt5_broker_time: `${yesterday}T23:50:00` })
  await openDayOf(page, accountId, today)
}

const LANGUAGES: { language: 'en' | 'fa'; storage: StorageState | undefined }[] = [
  // English inherits the project's storage, so it runs LTR in `e2e` and RTL in `e2e-rtl`.
  { language: 'en', storage: undefined },
  {
    language: 'fa',
    storage: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] },
  },
]

for (const colorScheme of ['dark', 'light'] as const) {
  for (const { language, storage } of LANGUAGES) {
    test.describe(`${language}, ${colorScheme}`, () => {
      test.use(storage === undefined ? { colorScheme } : { colorScheme, storageState: storage })

      test('the broker stamp sits under the time, inside its column, on a folded #trade', async ({ page }) => {
        await twoStampedTrades(page, `Stamp folded ${language} ${colorScheme}`)
        await expectStampInItsColumn(page, true)
      })

      test('and on an open one', async ({ page }) => {
        await twoStampedTrades(page, `Stamp open ${language} ${colorScheme}`)
        await unfoldAll(page)
        await expectStampInItsColumn(page, false)
      })
    })
  }
}
