import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { TAB_SIZE } from '../client/features/plan-pin/pip.ts'
import { parseStatus } from '../shared/chart-indicator/status.ts'
import { openDb } from '../server/db/connection.ts'
import { dataPathsOf } from '../server/db/paths.ts'
import { currentRun } from '../server/dev/test-ports.ts'
import { recordOffset } from '../server/repository/broker-clock-offsets.ts'
import { brokerDayOfUnix, brokerNowUnix } from '../shared/broker-day.ts'
import { localDay } from '../shared/time.ts'
import { openDayOf } from './account-api.ts'
import { shardJournalRoot } from './seed-definitions.ts'

/**
 * **«پنل پلن‌ها»'s tabs and «سطوح» — his levels from a paste to the indicator's file, in a REAL always-on-top window**
 * (CHART-1, the plan's §2.1–§2.4 and §6; D-1133). A cross-process journey, the session's one new spec: a login bound to
 * the account with its clock measured (seeded in this shard's own journal), the panel opened by its button, «سطوح»
 * pressed, his own example pasted (Ctrl+V) — then the bytes of this shard's `levels_<login>_XAUUSD.csv`, written before
 * the write answered; the heading kept in the box with its reason; «برداشتن همه» → `#end,0`; «واگرد» → back; a status
 * file written by the test plays the indicator → «کشیده‌شده 9 از 9»; and the tab at its asked size, 320 px, in both
 * directions (the list scrolls, the box stays, the window never scrolls sideways). And «اندیکاتور» (D-1134): the played
 * status's switches, in its order and no other; a press → this login's `settings_<login>.csv`; «Back to the indicator's
 * inputs» → `#end,0`.
 *
 * **Cannot see**: MetaTrader reading the file, its drawing, and Farsi shaped on the chart — his hand tests H4–H5.
 */

const ZWNJ = '‌'
const EN = '–'
const HAMZA = 'ٔ'
/** His example (note #N-X4FHS item 2), as the plan's §1.1 copied it: a heading and eight rows — nine levels. */
const PASTE = [
  'سطح\tمعنی',
  `3640.50\tسقف پایین${ZWNJ}تر صبح؛ مرز کانال`,
  `3631.50\tسقف پایین${ZWNJ}تر قبلی`,
  `3625.00${EN}3628.90\tناحیه${HAMZA} فروش؛ چهار تست در 90 دقیقه${HAMZA} اخیر`,
  `3619.30${EN}3620.50\tحمایت میانی M1`,
  `3612.00${EN}3613.74\tOR-L، شکسته و پس${ZWNJ}گرفته${ZWNJ}شده؛ آخرین تست 3612.00`,
  '3607.50\tکف روز',
  '3600.60\tکف دیروز صبح و RN 3600',
  `3577.20 / 3558.38\tکف پولبک دیروز / PDL و لبه${HAMZA} بالایی گپ`,
].join('\n')

const PREP = path.join(currentRun().dataRoot, 'mt5-prep')
const pinButton = (page: Page): Locator => page.getByRole('button', { name: 'Plans panel', exact: true })

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
})

/** An account bound to a login of its own, its broker clock measured at UTC+0 today — so it has a day and a file. */
async function boundAccount(page: Page, name: string): Promise<{ accountId: string; login: number; day: string }> {
  const login = 90_000_000 + Math.floor(Math.random() * 9_000_000)
  const response = await page.request.post('/api/accounts', {
    data: { name, account_type: 'PROP', broker: 'FTMO', currency: 'USD', opened_on: localDay(), initial_balance_minor: 1_000_000, risk_pct_max_bp: null, rr_min_hundredths: null, mt5_account_number: login },
  })
  expect(response.ok(), await response.text()).toBe(true)
  const accountId = ((await response.json()) as { id: string }).id
  const now = new Date()
  const day = brokerDayOfUnix(brokerNowUnix(now, 0)) // the broker's day at UTC+0, the clock measured below
  const db = openDb(dataPathsOf(shardJournalRoot()).dbFile)
  try {
    expect(recordOffset(db, { account_id: accountId, login, broker_day: day, offset_minutes: 0, measured_at: now.toISOString() }), 'its clock measured').toBe(true)
  } finally {
    db.close()
  }
  fs.mkdirSync(PREP, { recursive: true })
  return { accountId, login, day }
}

const fileOf = (login: number): string => path.join(PREP, `levels_${String(login)}_XAUUSD.csv`)
const linesOf = (login: number): string[] => (fs.existsSync(fileOf(login)) ? fs.readFileSync(fileOf(login), 'utf8').split('\r\n') : [])
const settingsOf = (login: number): string[] => {
  const file = path.join(PREP, `settings_${String(login)}.csv`)
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\r\n') : []
}

/** The status 1.03's `StatusText` is pinned to (the shared byte fixture), as this login's chart — fresh now. */
const FIXTURE = fs.readFileSync(path.join('indicator', 'tests', 'fixtures', 'status_96440_XAUUSD_M5.txt'), 'utf8')
function playIndicator(login: number, day: string, levelsDrawn: number): void {
  const status = FIXTURE.replace('v1,96440,', `v1,${String(login)},`).replace(/drawn,levels,[^,]+,10,0/, `drawn,levels,${day},${String(levelsDrawn)},0`)
  fs.writeFileSync(path.join(PREP, `status_${String(login)}_XAUUSD_M5.txt`), status)
}

test('his example pasted in «سطوح» reaches the levels file at once; remove all, undo, and the indicator’s report', async ({ page, context }, info) => {
  const { accountId, login, day } = await boundAccount(page, `Levels (${info.project.name})`)
  await openDayOf(page, accountId, localDay())
  const [panel] = await Promise.all([context.waitForEvent('page'), pinButton(page).click()])

  // The tabs: «پلن‌ها» first and shown; «سطوح» pressed.
  await expect(panel.getByRole('tab')).toHaveText(['Plans', 'Levels', 'Indicator'])
  await expect(panel.getByRole('tab', { name: 'Plans' })).toHaveAttribute('aria-selected', 'true')
  await panel.getByRole('tab', { name: 'Levels' }).click()
  await expect(panel.getByRole('tab', { name: 'Levels' })).toHaveAttribute('aria-selected', 'true')
  await expect(panel.getByRole('tabpanel')).toContainText('No level today.')
  await panel.getByLabel('Symbol').selectOption('XAUUSD')

  // Paste is the press: nine levels written, the heading kept in the box with its reason (never dropped silently).
  const box = panel.locator('[data-levels-box]')
  await page.evaluate((text) => navigator.clipboard.writeText(text), PASTE)
  await box.focus()
  await panel.keyboard.press('ControlOrMeta+V')
  const rows = panel.locator('[data-level-row]')
  await expect(rows).toHaveCount(9)
  await expect(box).toHaveValue('سطح\tمعنی\n') // the kept heading, then a line of its own for the next paste
  await expect(panel.locator('[data-kept-read="heading"]')).toContainText('a heading — no price')
  await expect(rows.first()).toContainText('3640.50')
  await expect(rows.nth(2)).toContainText(`3625.00${EN}3628.90`)

  // The file was written before the write answered: its head, nine rows, the count, his words in UTF-8.
  const written = linesOf(login)
  expect(written[0]).toBe(`#hamrah-levels v1,${String(login)},XAUUSD,${day}`)
  expect(written.filter((line) => /^[0-9a-f-]{36},/.test(line))).toHaveLength(9)
  expect(written).toContain('#end,9')
  await expect(box, 'the box keeps the focus through its write').toBeFocused()
  expect(fs.readFileSync(fileOf(login)).includes(Buffer.from(`سقف پایین${ZWNJ}تر صبح؛ مرز کانال`, 'utf8'))).toBe(true)

  // «برداشتن همه»: the file says none; «واگرد» within 15 s brings all nine back.
  await panel.locator('[data-levels-remove-all]').click()
  await expect(rows).toHaveCount(0)
  expect(linesOf(login)).toContain('#end,0')
  await expect(panel.locator('[data-levels-undo]')).toContainText('9 level(s) removed')
  await panel.locator('[data-levels-undo]').getByRole('button', { name: 'Undo' }).click()
  await expect(rows).toHaveCount(9)
  expect(linesOf(login)).toContain('#end,9')

  // A second paste, after the kept heading: it lands on a line of its own, never glued to it (the review of commit 9).
  await page.evaluate((text) => navigator.clipboard.writeText(text), '3590.00\tکف تازه')
  await box.focus()
  await panel.keyboard.press('ControlOrMeta+End')
  await panel.keyboard.press('ControlOrMeta+V')
  await expect(rows).toHaveCount(10)
  await expect(box).toHaveValue('سطح\tمعنی\n')
  expect(linesOf(login)).toContain('#end,10')

  // The indicator, played: its status file says it drew the ten — the head says so within a read or two.
  playIndicator(login, day, 10)
  await expect(panel.locator('[data-levels-drawn]')).toContainText('drawn 10 of 10', { timeout: 12_000 })

  // At the size its press asks (320 × 420), in either direction: nothing sideways, the list scrolls, the box stays.
  await panel.setViewportSize(TAB_SIZE)
  expect(await panel.evaluate(() => document.documentElement.scrollWidth), 'no sideways scroll at 320 px').toBeLessThanOrEqual(TAB_SIZE.width)
  const list = panel.locator('[data-levels-list]')
  expect(await list.evaluate((element) => element.scrollHeight > element.clientHeight), 'nine levels scroll inside the list').toBe(true)
  await list.evaluate((element) => { element.scrollTop = element.scrollHeight })
  await expect(box).toBeInViewport()
  expect(await panel.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight), 'the window itself never scrolls').toBe(0)
  const overlap = await rows.first().evaluate((row) => {
    const [price, label] = [row.children[0], row.children[1]].map((child) => child?.getBoundingClientRect())
    return price === undefined || label === undefined ? null : Math.max(0, Math.min(price.right, label.right) - Math.max(price.left, label.left))
  })
  expect(overlap, 'the price and his words never overlap').toBe(0)
})

/**
 * **His word of 2026-12-25 (D-1234)**: a paste goes to the symbol on screen, so «سطوح» comes back to the one he last chose
 * — after another tab, and after a reload — and a save names its symbol, in the panel and as the journal's toast. Another
 * account opens on its own first symbol.
 */
test('«سطوح» comes back to the symbol he last chose, for that account alone; a paste says the symbol it was saved under', async ({ page, context }, info) => {
  const { accountId } = await boundAccount(page, `Levels symbol (${info.project.name})`)
  const { accountId: other } = await boundAccount(page, `Levels other (${info.project.name})`)
  const levelsOf = async (id: string): Promise<Page> => {
    await openDayOf(page, id, localDay())
    const [panel] = await Promise.all([context.waitForEvent('page'), pinButton(page).click()])
    await panel.getByRole('tab', { name: 'Levels' }).click()
    await expect(panel.locator('[data-levels-tab]')).toBeVisible()
    return panel
  }
  const panel = await levelsOf(accountId)
  const symbol = panel.getByLabel('Symbol')
  const first = await symbol.inputValue()
  const chosen = await symbol.locator('option').last().getAttribute('value')
  if (chosen === null || chosen === first) throw new Error('the account offers two symbols at least')
  await symbol.selectOption(chosen)

  await page.evaluate((text) => navigator.clipboard.writeText(text), '3692')
  await panel.locator('[data-levels-box]').focus()
  await panel.keyboard.press('ControlOrMeta+V')
  await expect(panel.locator('[data-levels-saved]')).toHaveText(`1 level(s) saved under ${chosen}`)
  await expect(page.locator('[data-toast="levels-saved"]')).toContainText(`1 level(s) saved under ${chosen}`)

  await panel.getByRole('tab', { name: 'Plans' }).click()
  await panel.getByRole('tab', { name: 'Levels' }).click()
  await expect(symbol).toHaveValue(chosen)
  await panel.close()

  const again = await levelsOf(accountId)
  await expect(again.getByLabel('Symbol'), 'after a reload').toHaveValue(chosen)
  await expect(again.locator('[data-level-row]')).toHaveCount(1)
  await again.close()
  await expect((await levelsOf(other)).getByLabel('Symbol'), 'another account’s own').toHaveValue(first)
})

test('«اندیکاتور» draws the switches the indicator declares; a press writes its login’s settings file; back to its inputs', async ({ page, context }, info) => {
  const { accountId, login, day } = await boundAccount(page, `Indicator (${info.project.name})`)
  playIndicator(login, day, 0)
  await openDayOf(page, accountId, localDay())
  const [panel] = await Promise.all([context.waitForEvent('page'), pinButton(page).click()])
  await expect(panel.getByRole('tab')).toHaveText(['Plans', 'Levels', 'Indicator'])
  await panel.getByRole('tab', { name: 'Indicator' }).click()
  await expect(panel.locator('[data-indicator-chart="running"]')).toContainText('XAUUSD M5 · 1.03')

  // One control per declared item, in its order — nothing the status does not declare (no computation input, C14).
  const declared = parseStatus(FIXTURE)?.items.map((item) => item.key) ?? []
  await expect(panel.locator('[data-item]')).toHaveCount(declared.length)
  expect(await panel.locator('[data-item]').evaluateAll((items) => items.map((item) => item.getAttribute('data-item')))).toEqual(declared)
  await expect(panel.locator('[data-item="alert_atr5_h"] input')).toHaveValue('1.50')

  // A press: the whole set saved, and this login's settings file written at once.
  const or = panel.locator('[data-item="prep_or"]')
  await expect(or.getByRole('checkbox')).toBeChecked()
  await expect(or).toContainText('as the indicator’s input')
  await or.getByRole('checkbox').uncheck()
  await expect(or.getByRole('checkbox')).not.toBeChecked()
  await expect(or).not.toContainText('as the indicator’s input')
  await expect.poll(() => settingsOf(login)).toContain('prep_or,0')

  // A colour, once the picker closes on it — one save, not one per movement (the review of commit 10).
  await panel.locator('[data-item="color_level_r"] input[type="color"]').fill('#123456')
  await expect.poll(() => settingsOf(login)).toContain('color_level_r,#123456')

  // «Back to the indicator's inputs»: no override left, the file says none.
  await panel.locator('[data-indicator-reset]').click()
  await expect.poll(() => settingsOf(login)).toContain('#end,0')
  await expect(or).toContainText('as the indicator’s input')
})
