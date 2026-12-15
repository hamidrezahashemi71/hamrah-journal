import { spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test, type FrameLocator, type Page } from '@playwright/test'
import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { openDb } from '../server/db/connection.ts'
import { E2E_DATA_ROOT, MAX_SHARDS } from '../server/db/e2e-root.ts'
import { currentRun, DEFAULT_API_PORT, simWindowPorts, testShard } from '../server/dev/test-ports.ts'
import { exportText } from '../server/test-support/bar-day.ts'
import { rowsPrint } from '../server/test-support/rows-print.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { goldPlan } from './journal-api.ts'
import { toastOf } from './helpers.ts'
import { SIM_DAY, SIM_LOGIN, SIM_NEXT_DAY, simBars } from './sim-harness.ts'

/**
 * **One window, zero terminal** (SIM-3's one e2e): his journal's window starts the simulator itself — the supervisor,
 * the replay, the SIM journal, nothing stubbed — and shows it framed. «شبیه‌ساز» → a day from a pack (one not in the bar
 * file shown disabled) → 30× → a #plan → «پایان روز» → the session result, tagged SIM, with the day's exact numbers →
 * «روز بعد» → back to «کار». **His journal is byte-for-byte what it was**: every file of the shard's WORK journal and
 * every row of its database, before and after.
 *
 * The frame's page is this spec's own Vite (`vite.sim.config.ts`), so it is the tree as it is now; the WORK journal
 * reads `HAMRAH_SIM_ROOT`, `HAMRAH_SIM_CLIENT` and `HAMRAH_SIM_PAGE` from `playwright.config.ts` (`test-page.ts`).
 * Once per shard, in the default project — `e2e-rtl` ignores this file.
 */
test.describe.configure({ mode: 'serial' })

const REPO = fileURLToPath(new URL('..', import.meta.url))
const VITE = path.join(REPO, 'node_modules', 'vite', 'bin', 'vite.js')
const RUN = currentRun()
const PORTS = simWindowPorts(testShard(RUN.api - DEFAULT_API_PORT + 1, MAX_SHARDS))
/** A day of the pack the bar file does not hold: shown, and not to be pressed. */
const NOT_IN_FILE = '2025-03-14'

let vite: ChildProcess | null = null

/** Every file of his (the shard's WORK) journal but the database's, and every row of the database — as one digest. */
function journalPrint(root: string): string {
  const hash = createHash('sha256')
  const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? walk(full) : [full]
  })
  for (const file of walk(root).sort()) {
    const name = path.relative(root, file)
    if (/hamrah\.db(-wal|-shm)?$/.test(name)) continue // the rows are read below: a checkpoint moves bytes, not facts
    hash.update(name).update(fs.readFileSync(file))
  }
  // The one factory's readonly connection (rule 4); every table in one read, whatever its shape (`rows-print.ts`).
  const db = openDb(path.join(root, 'hamrah.db'), { readonly: true })
  try {
    hash.update(rowsPrint(db))
  } finally {
    db.close()
  }
  return hash.digest('hex')
}

test.beforeAll(() => {
  if (!path.resolve(PORTS.root).startsWith(`${E2E_DATA_ROOT}${path.sep}`)) throw new Error(`${PORTS.root} is not under data-e2e/`)
  // On disk too: a data-e2e/ that is a link, or a root that is one, would put the delete somewhere else.
  const real = fs.realpathSync.native(E2E_DATA_ROOT)
  if (real.toLowerCase() !== E2E_DATA_ROOT.toLowerCase()) throw new Error(`${E2E_DATA_ROOT} resolves to ${real}`)
  if (fs.existsSync(PORTS.root) && fs.lstatSync(PORTS.root).isSymbolicLink()) throw new Error(`${PORTS.root} is a link`)
  fs.rmSync(PORTS.root, { recursive: true, force: true })
  fs.mkdirSync(PORTS.root, { recursive: true })
  const bars = path.join(PORTS.root, 'XAUUSD_M1.csv')
  fs.writeFileSync(bars, exportText(simBars()), 'ascii')
  fs.writeFileSync(path.join(PORTS.root, 'sim.json'), JSON.stringify({
    v: 1, bars, day: SIM_NEXT_DAY, broker_offset_minutes: 120, spread_points_fallback: 20,
    account: { number: SIM_LOGIN, server: 'SIM-Server', company: 'SIM Broker', currency: 'USD', balance_minor: 1_000_000 },
    symbol: { name: 'XAUUSD', digits: 2, value_per_unit_minor: 10_000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, max_lot: 10_000, currency_profit: 'USD', tick_value_symmetric: true },
    ports: { journal: PORTS.journal, replay: PORTS.replay },
  }))
  fs.writeFileSync(path.join(PORTS.root, 'packs.json'), JSON.stringify({ v: 1, packs: [
    { id: 'trend', days: [] }, { id: 'range', days: [] }, { id: 'news', days: [] }, { id: 'red', days: [SIM_DAY, NOT_IN_FILE] },
  ] }))
  vite = spawn(process.execPath, [VITE, '--config', 'vite.sim.config.ts'], {
    cwd: REPO, stdio: 'ignore', windowsHide: true, env: { ...process.env, PORT: String(PORTS.journal), HAMRAH_WEB_PORT: String(PORTS.web) },
  })
})

test.afterAll(async ({ request }) => {
  await request.post('/api/sim-engine/stop').catch(() => undefined)
  if (vite !== null && vite.exitCode === null) {
    const ended = new Promise((resolve) => { vite?.once('exit', resolve) })
    vite.kill()
    await ended
  }
})

async function english(page: Page): Promise<void> {
  await page.addInitScript((pins) => {
    for (const { name, value } of pins) window.localStorage.setItem(name, value)
  }, [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }, ...HARNESS_PINS])
}

const modeChip = (page: Page, name: 'Work' | 'Simulator') => page.locator('[data-chips="window-mode"]').first().getByRole('button', { name })

test('the simulator in his window: a packed day played, ended and read — and his journal untouched', async ({ page }) => {
  test.setTimeout(240_000)
  await english(page)
  await page.goto('/')
  await expect(modeChip(page, 'Work')).toHaveAttribute('aria-pressed', 'true')
  const before = journalPrint(RUN.dataRoot)
  const accountsBefore = await (await page.request.get('/api/accounts')).text()

  // «شبیه‌ساز»: the engine starts on sim.json's day, and is framed once it answers as the SIM journal on its root.
  await modeChip(page, 'Simulator').click()
  await expect(page.locator('[data-sim-shell]')).toHaveAttribute('data-state', 'running', { timeout: 90_000 })
  await expect(page.locator('[data-sim-band-day]')).toHaveAttribute('data-sim-band-day', SIM_NEXT_DAY)

  // A day from «روزهای قرمز من»: the one the bar file holds plays; the one it does not is shown and cannot be pressed.
  await page.locator('[data-sim-day-toggle]').click()
  const red = page.locator('[data-sim-pack="red"]')
  await expect(red.locator(`[data-sim-pack-day="${NOT_IN_FILE}"]`)).toBeDisabled()
  await red.locator(`[data-sim-pack-day="${SIM_DAY}"]`).click()
  await expect(page.locator('[data-sim-band-day]')).toHaveAttribute('data-sim-band-day', SIM_DAY, { timeout: 90_000 })
  await expect(page.locator('[data-sim-shell]')).toHaveAttribute('data-state', 'running', { timeout: 90_000 })

  const frame: FrameLocator = page.frameLocator('[data-sim-frame]')
  const bar = frame.locator('[data-sim-bar]')
  await expect(bar.locator(`[data-sim-day="${SIM_DAY}"]`)).toBeVisible({ timeout: 30_000 })
  await expect(bar.locator('[data-sim-progress]')).toHaveAttribute('data-sim-progress', '4') // 01:05: 5 of 1379 minutes, in thousandths

  // The practice account the SIM journal opened with — through the frame's own origin, never his journal's.
  const sim = `http://127.0.0.1:${String(PORTS.web)}`
  const listed = (await (await page.request.get(`${sim}/api/accounts`)).json()) as { id: string; account_type: string; mt5_account_number: number | null }[]
  expect(listed).toEqual([expect.objectContaining({ account_type: 'SIM', mt5_account_number: SIM_LOGIN })])
  const accountId = listed[0]?.id ?? ''

  // 30×, played from the keyboard: Space plays, and the clock is seen to move; Space again pauses.
  await bar.locator('[data-chips="sim-speed"]').getByRole('button', { name: '30×' }).click()
  const clockOf = async (): Promise<number> => Number(await bar.locator('[data-sim-clock]').getAttribute('data-sim-clock'))
  const paused = await clockOf()
  await frame.locator('body').press(' ')
  await expect(bar).toHaveAttribute('data-playing', 'true')
  await expect.poll(clockOf, { timeout: 20_000 }).toBeGreaterThan(paused)
  await frame.locator('body').press(' ')
  await expect(bar).toHaveAttribute('data-playing', 'false')
  // → is one bar — the bar's, not the journal's day step.
  const stood = await clockOf()
  await frame.locator('body').press('ArrowRight')
  await expect.poll(clockOf).toBe(stood + 60)
  // The selected tab by its accessible name — the date; the cell itself says the weekday (UX-14 item 1, D-1198).
  await expect(frame.getByRole('tab', { selected: true })).toHaveAttribute('aria-label', /^12 Mar,/)

  // A #plan on the played day — gold defined from the replay's own /symbol first — then «پایان روز» from its strip.
  const defined = await page.request.post(`${sim}/api/terminal/definitions/XAUUSD`)
  expect(defined.ok(), await defined.text()).toBe(true)
  const plan = await page.request.post(`${sim}/api/cards`, { data: goldPlan(accountId, SIM_DAY, 289_800, 10) })
  expect(plan.status(), await plan.text()).toBe(201)
  await frame.locator('[data-day-end]').click()
  await frame.getByRole('dialog').getByRole('button', { name: 'My decision' }).click()
  await frame.locator('[data-day-end-save]').click()

  // The result opens of itself: tagged SIM, the day's own numbers — one plan written, no trade.
  const result = frame.locator(`[data-sim-result="${SIM_DAY}"]`)
  await expect(result).toBeVisible()
  await expect(frame.locator('[data-sim-result-mode]')).toHaveAttribute('data-sim-result-mode', 'SIM')
  await expect(result.locator('[data-review-facts]')).toContainText('Trades0 · closed 0')
  await expect(result.locator('[data-review-facts]')).toContainText('written 1 · filled 0 · not taken 0 · not filled 0 · open 1')

  // «روز بعد»: the next day, from the result.
  await frame.locator('[data-sim-result-next]').click()
  await expect(bar.locator(`[data-sim-day="${SIM_NEXT_DAY}"]`)).toBeVisible({ timeout: 30_000 })

  // Back to «کار»: his journal, as it was — every file, every row, every account.
  await modeChip(page, 'Work').click()
  await expect(page.locator('[data-sim-shell]')).toHaveCount(0)
  expect(await (await page.request.get('/api/accounts')).text()).toBe(accountsBefore)
  expect(journalPrint(RUN.dataRoot)).toBe(before)
})

/**
 * **SIM-3d** (owner's ruling 2026-10-27, D-759, D-760): a pack is a list — a day added from the bar file's calendar, one
 * taken out with × — and a random day's date is nowhere in the framed journal: not its address (a token, through a
 * reload too), not its tabs («Played day · Thursday»), not its month. The result names it only after «پایان روز»;
 * the dates shown again lift the token. His journal, again, untouched.
 */
test('a random day, its date veiled in the framed journal until the day is ended — and packs edited as lists', async ({ page }) => {
  test.setTimeout(240_000)
  await english(page)
  await page.goto('/')
  await expect(modeChip(page, 'Work')).toHaveAttribute('aria-pressed', 'true')
  const before = journalPrint(RUN.dataRoot)
  await modeChip(page, 'Simulator').click()
  await expect(page.locator('[data-sim-shell]')).toHaveAttribute('data-state', 'running', { timeout: 90_000 })

  // The packs, as lists: no JSON field; × takes a day out, «+ Day» adds one from the file's own month. Their one home is
  // Settings → «شبیه‌ساز» (UX-6B, D-820): the band's «Settings» goes there, back in his journal's view.
  await page.locator('[data-sim-settings-link]').click()
  await expect(page.locator('[data-settings-pane="sim"]')).toBeVisible()
  await expect(page.locator('[data-sim-shell]')).toHaveCount(0)
  const red = page.locator('[data-sim-pack-edit="red"]')
  await expect(page.locator('[data-sim-packs] textarea')).toHaveCount(0)
  await red.locator(`[data-sim-pack-remove="${NOT_IN_FILE}"]`).click()
  await expect(red.locator(`[data-sim-pack-edit-day="${NOT_IN_FILE}"]`)).toHaveCount(0)
  await red.locator('[data-sim-pack-add="red"]').click()
  await red.locator(`[data-sim-day="${NOT_IN_FILE}"]`).isDisabled().then((off) => { expect(off).toBe(true) }) // not in the file
  await red.locator(`[data-sim-day="${SIM_NEXT_DAY}"]`).click()
  await expect(toastOf(page, 'sim-packs')).toHaveCount(1)
  await expect(toastOf(page, 'sim-packs').locator('[data-toast-text]')).toHaveText('Packs saved.')
  // The file, once the last press's save has landed: «Packs saved.» was also the remove's answer (seen red in a full run).
  const redDays = (): string[] | undefined =>
    (JSON.parse(fs.readFileSync(path.join(PORTS.root, 'packs.json'), 'utf8')) as { packs: { id: string; days: string[] }[] }).packs.find((pack) => pack.id === 'red')?.days
  await expect.poll(redDays).toEqual([SIM_DAY, SIM_NEXT_DAY])
  // Back to the simulator: still running — the switch shows it again, it does not start it again.
  await modeChip(page, 'Simulator').click()
  await expect(page.locator('[data-sim-shell]')).toHaveAttribute('data-state', 'running', { timeout: 90_000 })

  // «Random day, date hidden»: the band says so, and the framed journal names no date anywhere.
  await page.locator('[data-sim-day-toggle]').click()
  await page.locator('[data-sim-random]').click()
  await expect(page.locator('[data-sim-band-day]')).toHaveAttribute('data-sim-band-day', '', { timeout: 90_000 })
  await expect(page.locator('[data-sim-shell]')).toHaveAttribute('data-state', 'running', { timeout: 90_000 })
  const frame = page.frameLocator('[data-sim-frame]')
  const framed = () => page.frames().find((one) => one.url().startsWith(`http://127.0.0.1:${String(PORTS.web)}/`))
  const veiled = async (): Promise<void> => {
    await expect(frame.getByRole('tab', { selected: true }).locator('[data-played-day]')).toHaveText('Played day · Thursday', { timeout: 30_000 })
    await expect.poll(() => framed()?.url() ?? '').toMatch(/#\/accounts\/[^/?]+\/played$/)
    // No date in the address: neither a `day=` nor a month segment (the account's id is a UUID, which may hold `1234-56`).
    expect(framed()?.url()).not.toMatch(/day=|\/\d{4}-\d{2}(?:[/?]|$)/)
    // No ordinary day cell: each carries its date in its name and tooltip (UX-14 item 1, D-1198) — only the played tab.
    await expect(frame.locator('[data-weekday]')).toHaveCount(0)
    await expect(frame.locator('[data-played-month]')).toHaveText('Played day')
    await expect(frame.getByRole('button', { name: 'Previous month' })).toBeDisabled()
  }
  await veiled()
  // A reload of the hidden day: the address is still the token, and no date is drawn.
  await framed()?.evaluate(() => { window.location.reload() })
  await veiled()

  // The result before «پایان روز» names no date; after it, it does.
  const bar = frame.locator('[data-sim-bar]')
  await bar.locator('[data-sim-result-open]').click()
  await expect(frame.locator('[data-sim-result="veiled"]')).toBeVisible()
  await expect(frame.locator('[data-sim-result-date]')).toHaveCount(0)
  await frame.getByRole('dialog').getByRole('button', { name: 'Close' }).last().click()
  await frame.locator('[data-day-end]').click()
  await frame.getByRole('dialog').getByRole('button', { name: 'My decision' }).click()
  await frame.locator('[data-day-end-save]').click()
  await bar.locator('[data-sim-result-open]').click()
  await expect(frame.locator('[data-sim-result-date]')).toContainText(SIM_NEXT_DAY)
  await frame.getByRole('dialog').getByRole('button', { name: 'Close' }).last().click()

  // The dates shown again: the token is lifted, and the address names the day.
  await bar.locator('[data-sim-op="hide_dates"]').click()
  await expect.poll(() => framed()?.url() ?? '').toContain(`day=${SIM_NEXT_DAY}`)
  await expect(frame.getByRole('tab', { selected: true })).toHaveAttribute('aria-label', /^13 Mar,/)

  await modeChip(page, 'Work').click()
  await expect(page.locator('[data-sim-shell]')).toHaveCount(0)
  expect(journalPrint(RUN.dataRoot)).toBe(before)
})
