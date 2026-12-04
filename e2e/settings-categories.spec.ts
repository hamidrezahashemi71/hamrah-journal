import { expect, test, type Locator, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { accountByApi } from './account-api.ts'
import { openSettings, saveSettings, toastOf } from './helpers.ts'

/**
 * **Settings by category, and the toast** (UX-6B, D-818, D-819) — only what a real browser can prove. The rules of a
 * category's one save, the search and the toast's queue are pure and held by Vitest (`categorySave.test.ts`,
 * `toastQueue.test.ts`, `registry.test.ts`); here: where things are drawn in both directions, a toast over a modal, what
 * a save actually sends, and the question before leaving. Every spec runs LTR (`e2e`) and RTL (`e2e-rtl`, D-153).
 *
 * The edits here are this test's own: a browser's local clock (this context's storage), the test's own account — never
 * a journal-wide row another spec reads.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

const boxOf = async (locator: Locator, what: string): Promise<{ x: number; y: number; width: number; height: number }> => {
  const box = await locator.boundingBox()
  if (box === null) throw new Error(`${what} is not drawn`)
  return box
}
const isRtl = (page: Page): Promise<boolean> => page.evaluate(() => document.documentElement.dir === 'rtl')

test('the nav is at the inline-start, a toast at the inline-end, and the keyboard reaches the pane and its save', async ({ page }) => {
  await page.setViewportSize({ width: 1330, height: 900 })
  await openSettings(page, 'journal')
  const rtl = await isRtl(page)
  const nav = await boxOf(page.locator('[data-settings-nav]'), 'the nav')
  const pane = await boxOf(page.locator('[data-settings-pane="journal"]'), 'the pane')
  if (rtl) expect(nav.x, 'right to left: the nav is right of the pane').toBeGreaterThan(pane.x)
  else expect(nav.x, 'left to right: the nav is left of the pane').toBeLessThan(pane.x)
  // The current category is said, not only shown.
  await expect(page.locator('[data-settings-category="journal"]')).toHaveAttribute('aria-current', 'page')

  // A nav item is a link: Enter on it moves, and Tab from the nav's end lands in the pane.
  await page.locator('[data-settings-category="alerts"]').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-settings-pane="alerts"]')).toBeVisible()
  await page.locator('[data-settings-category="journal"]').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-settings-pane="journal"]')).toBeVisible()
  // The pane's heading is drawn at once, its form only once the accounts are read (`settled`): on a loaded machine a Tab
  // pressed before then has nothing in the pane to land on (WATCH-1's gate, 2026-11-11, D-957). Wait for the form's first
  // control — the assertion below is unchanged.
  await expect(page.locator('[data-settings-pane="journal"] [data-local-clock]')).toBeVisible()
  await page.locator('[data-settings-category="sim"]').focus()
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => document.activeElement?.closest('[data-settings-pane]') !== null), 'Tab from the nav is in the pane').toBe(true)

  // A tick, and Ctrl+Enter is the category's «ذخیره»: one toast, in the bottom inline-end corner.
  const save = page.locator('[data-settings-save]')
  await expect(save).toBeDisabled()
  await page.locator('[data-local-clock]').focus()
  await page.keyboard.press('Space')
  await expect(save).toBeEnabled()
  await page.keyboard.press('Control+Enter')
  const toast = toastOf(page, 'settings-journal')
  await expect(toast).toHaveCount(1)
  await expect(toast).toHaveAttribute('role', 'status')
  await expect(toast.locator('[data-toast-text]')).toHaveText('Saved.')
  await expect(save).toBeDisabled()
  const drawn = await boxOf(toast, 'the toast')
  const width = page.viewportSize()?.width ?? 0
  if (rtl) expect(drawn.x, 'right to left: bottom-left').toBeLessThan(width / 2)
  else expect(drawn.x + drawn.width, 'left to right: bottom-right').toBeGreaterThan(width / 2)
  expect(drawn.y + drawn.height, 'at the bottom').toBeGreaterThan(900 / 2)
  // A success leaves by itself.
  await expect(toast).toHaveCount(0, { timeout: 10_000 })
})

test('a toast raised inside a dialog is drawn in it — Esc and × close the toast and never the dialog', async ({ page }) => {
  await page.route('**/api/setups', (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 500, json: { error: 'The store refused it.' } }) : route.continue()))
  await openSettings(page, 'journal')
  await page.locator('[data-setup-add]').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Name', { exact: true }).fill('Toast over a dialog')
  await dialog.getByLabel('Version', { exact: true }).fill('1')
  await dialog.locator('[data-setup-save]').click()

  const toast = dialog.locator('[data-toast]')
  await expect(toast).toHaveCount(1)
  await expect(toast).toBeVisible()
  await expect(toast).toHaveAttribute('role', 'alert')
  await expect(toast).toHaveAttribute('data-toast-tone', 'error')
  // An error stays until closed; the typed text is still typed (UX rule 4).
  await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Toast over a dialog')

  await toast.locator('[data-toast-close]').focus()
  await page.keyboard.press('Escape')
  await expect(toast).toHaveCount(0)
  await expect(dialog).toBeVisible()

  await dialog.locator('[data-setup-save]').click()
  await expect(toast).toHaveCount(1)
  await toast.locator('[data-toast-close]').click()
  await expect(toast).toHaveCount(0)
  await expect(dialog).toBeVisible()
})

test('a «حساب» save sends that category’s routes, in the pane’s order, and nothing else', async ({ page }, testInfo) => {
  const name = `Category writes (${testInfo.project.name})`
  const accountId = await accountByApi(page, name, NO_RULES)
  await openSettings(page, 'account', accountId)
  const writes: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET' && request.url().includes('/api/')) writes.push(`${request.method()} ${new URL(request.url()).pathname}`)
  })

  await page.locator('[data-account-facts]').getByLabel('Name', { exact: true }).fill(`${name} renamed`)
  await page.locator('[data-guard-setting="noStopSeconds"]').fill('45')
  await page.locator('[data-day-rule="maxTrades"]').fill('3')
  await saveSettings(page, 'account')

  expect(writes).toEqual([
    `PATCH /api/accounts/${accountId}`,
    `PUT /api/live/accounts/${accountId}/guard-settings`,
    `PUT /api/live/accounts/${accountId}/day-rules`,
  ])
  expect(writes.filter((write) => /telegram|ai\/key|executor\/token/.test(write))).toEqual([])
  expect(await (await page.request.get(`/api/live/accounts/${accountId}/guard-settings`)).json()).toMatchObject({ no_stop_seconds: 45, max_trades_per_day: 3 })
})

/**
 * DESK-NOTIFY-1 (0084, D-1097): «اعلان‌ها» — the fill's sound is on for a new account; one press writes that one voice, as
 * pressed, outside the category's save (nothing left to save, no leave question); it is the server's, so a reload keeps it.
 * DESK-NOTIFY-1B item 6 (D-1137): turning it back ON plays its chime once, at half loudness, as the test — turning it off, none.
 * The page's Web Audio is counted, not heard: every source started, and the gain it went through.
 */
test('«اعلان‌ها»: the fill’s speaker is on, a press writes that voice alone, and a reload keeps it off', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    const started: number[] = []
    Object.assign(window, { soundTests: started })
    const Real = window.AudioContext
    window.AudioContext = class extends Real {
      override createBufferSource(): AudioBufferSourceNode {
        const source = super.createBufferSource()
        const start = source.start.bind(source)
        source.connect = ((node: GainNode) => { Object.assign(source, { through: node.gain.value }); return node }) as unknown as typeof source.connect
        source.start = () => { started.push((source as unknown as { through: number }).through); start() }
        return source
      }
    }
  })
  const tests = (): Promise<number[]> => page.evaluate(() => (window as unknown as { soundTests: number[] }).soundTests)
  const name = `Voices (${testInfo.project.name})`
  const accountId = await accountByApi(page, name, NO_RULES)
  await openSettings(page, 'account', accountId)
  // Its title is its legend, on its border as its neighbours' are (UX-12B item 00): the block is a group of that name.
  await expect(page.getByRole('group', { name: 'Notices', exact: true }).locator('legend')).toHaveText('Notices')
  // And «حساب»'s other three (his ruling of 2026-12-01): each a group named by the legend its own border carries.
  for (const [title, block] of [['Rule consistency', '[data-rules-banner]'], ['Live guard', '[data-guard-settings]'], ['Day rules', '[data-day-rules-form]']] as const) {
    const group = page.getByRole('group', { name: title, exact: true })
    await expect(group.locator('> legend')).toHaveText(title)
    await expect(page.locator(block).locator('> legend')).toHaveText(title)
    // On the border, not under it: nothing of the block is above its title.
    expect(await group.evaluate((box) => Math.round((box.querySelector(':scope > legend')?.getBoundingClientRect().top ?? -1) - box.getBoundingClientRect().top))).toBe(0)
  }
  const speaker = page.locator('[data-voices] [data-voice="fill_sound"]')
  await expect(speaker).toHaveAttribute('aria-pressed', 'true')
  await expect(speaker).toHaveAttribute('data-icon', 'volume2')
  const writes: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET' && request.url().includes('/api/')) writes.push(`${request.method()} ${new URL(request.url()).pathname}`)
  })
  await speaker.click()
  await expect(speaker).toHaveAttribute('aria-pressed', 'false')
  await expect(speaker).toHaveAttribute('data-icon', 'volumeX')
  expect(writes).toEqual([`PUT /api/live/accounts/${accountId}/voices`])
  await expect(page.locator('[data-settings-save]')).toBeDisabled()
  expect(await (await page.request.get(`/api/live/accounts/${accountId}/voices`)).json()).toEqual({ signal_notice: 0, fill_sound: 0, order_end_sound: 1 })
  expect(await tests()).toEqual([]) // turned off: no test
  await page.reload()
  await expect(page.locator('[data-voices] [data-voice="fill_sound"]')).toHaveAttribute('aria-pressed', 'false')
  // On again: the chime once, at half loudness (`TEST_SOFTLY`), once the journal has said it is on.
  await page.locator('[data-voices] [data-voice="fill_sound"]').click()
  await expect(page.locator('[data-voices] [data-voice="fill_sound"]')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(tests).toEqual([0.5])
})

test('leaving a category with an edit asks first — the nav, the sidebar and the back button alike', async ({ page }) => {
  await openSettings(page, 'journal')
  const clock = page.locator('[data-local-clock]')
  const was = await clock.isChecked()
  await clock.click()
  // The edit is registered once the category's «ذخیره» comes alive — a move a frame earlier would not be asked about.
  await expect(page.locator('[data-settings-save]')).toBeEnabled()
  const question = page.getByRole('dialog', { name: 'Not saved — leave?' })

  await page.locator('[data-settings-category="alerts"]').click()
  await expect(question).toBeVisible()
  await expect(page).toHaveURL(/#\/settings\/journal/)
  await question.locator('[data-leave="stay"]').click()
  await expect(question).toHaveCount(0)
  await expect(page.locator('[data-settings-pane="journal"]')).toBeVisible()
  await expect(clock).toBeChecked({ checked: !was })

  await page.locator('[data-sidebar]').getByRole('link', { name: 'Accounts', exact: true }).click()
  await expect(question).toBeVisible()
  await question.locator('[data-leave="go"]').click()
  await expect(page).toHaveURL(/#\/accounts$/)
  await expect(question).toHaveCount(0)

  // Nothing was saved: the tick is as it was before. Reached by the app's own links, so the back button below moves
  // within this page as his does — a `goto` would load a new document, and back would leave it, not this category.
  await page.locator('[data-sidebar]').getByRole('link', { name: 'Settings', exact: true }).click()
  await page.locator('[data-settings-category="journal"]').click()
  await expect(page.locator('[data-settings-pane="journal"]')).toBeVisible()
  await expect(clock).toBeChecked({ checked: was })
  await clock.click()
  await expect(page.locator('[data-settings-save]')).toBeEnabled()
  await page.goBack()
  await expect(question).toBeVisible()
  await expect(page).toHaveURL(/#\/settings\/journal/)
  await question.locator('[data-leave="stay"]').click()
  await expect(page.locator('[data-settings-pane="journal"]')).toBeVisible()
  await expect(clock).toBeChecked({ checked: !was })
})

test('a language chosen with an edit open is asked about first, and written only after «بروم»', async ({ page }) => {
  // DS-2 item 00 (D-822): the write used to land before the browser's own question, so "stay" still switched it.
  await openSettings(page, 'journal')
  const stored = (): Promise<string | null> => page.evaluate((key) => window.localStorage.getItem(key), LANGUAGE_STORAGE_KEY)
  const was = await stored()
  const other = was === 'fa' ? 'en' : 'fa'
  await page.locator('[data-local-clock]').click()
  await expect(page.locator('[data-settings-save]')).toBeEnabled()
  const question = page.getByRole('dialog', { name: 'Not saved — leave?' })

  await page.locator(`[data-language-choice="${other}"]`).click()
  await expect(question).toBeVisible()
  expect(await stored(), 'nothing is written while the question is open').toBe(was)
  await question.locator('[data-leave="stay"]').click()
  await expect(question).toHaveCount(0)
  expect(await stored(), '«بمانم» keeps the language in force').toBe(was)
  await expect(page.locator(`[data-language-choice="${was ?? 'fa'}"]`)).toBeChecked()

  await page.locator(`[data-language-choice="${other}"]`).click()
  await expect(question).toBeVisible()
  await question.locator('[data-leave="go"]').click()
  await expect(page.locator('html')).toHaveAttribute('lang', other)
  expect(await stored()).toBe(other)
})

test('«شبیه‌ساز»: packs the server never sent, and a file dialog it refused, are said — not an empty block (DS-2 item 00)', async ({ page }) => {
  // D-823: both were `() => undefined`, and a refused dialog read as one he had closed.
  await page.route('**/api/sim-engine/packs', (route) => route.abort())
  await page.route('**/api/sim-engine/days', (route) => route.abort())
  await page.route('**/api/sim-engine/pick-file', (route) => route.fulfill({ status: 500, json: { error: 'the file dialog did not start' } }))
  await openSettings(page, 'sim')
  await expect(toastOf(page, 'sim-packs')).toHaveAttribute('data-toast-tone', 'error')

  await page.locator('[data-sim-pick]').click()
  await expect(toastOf(page, 'sim-pick')).toHaveAttribute('data-toast-tone', 'error')
  await expect(toastOf(page, 'sim-pick').locator('[data-toast-text]')).toHaveText('the file dialog did not start')

  // UX-7 item 2 (D-847): and in the simulator's window, its day picker — the packs it never got, a day the engine refused.
  const stopped = { state: 'stopped', page_url: null, refusals: [], settings: null, bars_found: true, day: '2025-03-12', hidden: false }
  await page.route('**/api/sim-engine', (route) => route.fulfill({ json: stopped }))
  await page.route('**/api/sim-engine/start', (route) => route.fulfill({ json: stopped }))
  await page.route('**/api/sim-engine/heartbeat', (route) => route.fulfill({ status: 204 }))
  await page.route('**/api/sim-engine/days', (route) => route.fulfill({ json: { days: ['2025-03-12', '2025-03-13'], error: null } }))
  await page.route('**/api/sim-engine/day', (route) => route.fulfill({ status: 409, json: { error: 'the bar file holds no 2025-03-13' } }))
  await page.locator('[data-chips="window-mode"]').first().getByRole('button', { name: 'Simulator' }).click()
  await page.locator('[data-sim-day-toggle]').click()
  await expect(toastOf(page, 'sim-day-packs')).toHaveAttribute('data-toast-tone', 'error')
  await page.locator('[data-sim-day="2025-03-13"]').click()
  await expect(toastOf(page, 'sim-day')).toHaveAttribute('data-toast-tone', 'error')
  await expect(toastOf(page, 'sim-day').locator('[data-toast-text]')).toHaveText('the bar file holds no 2025-03-13')
})
