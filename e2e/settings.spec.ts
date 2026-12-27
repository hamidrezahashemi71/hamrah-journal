import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'

import type { AiSourceInUse } from '../shared/schemas/ai-source.ts'
import type { SetupInput, SetupInUse } from '../shared/schemas/setup.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { dialogClosed, discardPrompt, openSettings } from './helpers.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'
import { kindRow } from './kind-row.ts'

/**
 * **The Settings page, through the browser** (SET-1, migration 0029): he defines a setup and uses it on a trade; a
 * change to a version a card names is saved as a new version, and the old card is untouched; a retired version leaves
 * the picker and stays on its card. And an AI is named from a note's own form, renamed on the Settings page — renamed
 * on the card with it — hidden, and deleted only when no card names it.
 *
 * The rules are held where they are cheap to hold: the versioning rule in `shared/setups/edit.test.ts`, the writes in
 * `settings.integration.test.ts`, the form's own state in `setupForm.test.ts`. What this proves is the screen.
 *
 * **Both lists are the journal's**, and a shard's journal is shared by every spec in it and by both projects. So
 * every name here is this run's own (`unique`), and nothing here retires, renames or deletes a row another spec reads:
 * `SP2L v1.0`, `Claude` and `ChatGPT` are looked at and left alone.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const dialog = (page: Page): Locator => page.getByRole('dialog')
const box = (page: Page, label: string): Locator => dialog(page).getByLabel(label, { exact: true })

/** A name no other test, project or retry of this run has used — a setup's name is at most 24 characters, a source's too. */
function unique(info: TestInfo, stem: string): string {
  return `${stem}${info.project.name === 'e2e' ? 'a' : 'b'}${String(info.retry)}${String(Date.now() % 100_000)}`
}

const setupRow = (page: Page, title: string): Locator => page.locator('[data-settings="setups"] [data-setup]').filter({ hasText: title })
const sourceRow = (page: Page, name: string): Locator => page.locator('[data-settings="ai-sources"] [data-ai-source]').filter({ hasText: name })
const setupsOf = async (page: Page): Promise<SetupInUse[]> => (await (await page.request.get('/api/setups')).json()) as SetupInUse[]
const sourcesOf = async (page: Page): Promise<AiSourceInUse[]> => (await (await page.request.get('/api/ai-sources')).json()) as AiSourceInUse[]

/*
 * Three cases where there was one, at its own commas (FLAKY-3's way): in one test they ran past the 30-s limit under four
 * shards' load (GATE 4a's first gate, 2026-12-26). What the case before proved is made by the route here, and every
 * assertion is still made.
 */
const LINES = ['حجم طبق پلن است', 'Price is at the range low'] as const
const inputOf = (name: string, version: string, checklist: SetupInput['checklist']): SetupInput =>
  ({ name, version, description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist })

interface MadeSetup { readonly accountId: string; readonly today: string; readonly id: string }

/** An account, and the setup's first version with its two lines — no card names it yet. */
async function setupByApi(page: Page, name: string): Promise<MadeSetup> {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Settings ${name}`, NO_RULES)
  const response = await page.request.post('/api/setups', { data: inputOf(name, '1', LINES.map((wording) => ({ wording }))) })
  expect(response.status(), await response.text()).toBe(201)
  const { id } = (await response.json()) as { id: string }
  return { accountId, today, id }
}

/** A #trade of today saved under it with its first line answered, and the setup as the list then has it. */
async function tradeUnder(page: Page, { accountId, today, id }: MadeSetup): Promise<{ first: SetupInUse; trade: { id: string } }> {
  const trade = await postCard(page, { account_id: accountId, kind: 'TRADE', day: today, body: 'Bought the low', timeframe: null, setup_id: id, checklist_answers: { 1: 'YES' } })
  const first = (await setupsOf(page)).find((setup) => setup.id === id)
  if (first === undefined) throw new Error('the setup is in the list')
  return { first, trade }
}

test('a setup is defined, and used on a trade at once', async ({ page }, info) => {
  const { today } = todayAndYesterday()
  const name = unique(info, 'BL')
  const accountId = await accountByApi(page, `Settings ${name}`, NO_RULES)

  // --- The sidebar's item leads to the page, which lists the two setups every journal begins with.
  await page.goto('/#/accounts')
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page).toHaveURL(/#\/settings\/account(\?|$)/)
  // UX-6B (D-819): Settings opens on «حساب»; the lists he keeps are «ژورنال»'s, one press away in the nav.
  await page.locator('[data-settings-category="journal"]').click()
  await expect(page).toHaveURL(/#\/settings\/journal(\?|$)/)
  await expect(page.locator('[data-settings-pane="journal"]')).toBeVisible()
  await expect(setupRow(page, 'SP2L v1.0')).toContainText('8 checklist items')
  await expect(setupRow(page, 'SP2L v1.0')).toContainText('own exit plan')
  const builtIn = setupRow(page, 'Main')
  await expect(builtIn).toContainText('built in')
  await expect(builtIn.getByRole('button')).toHaveCount(0)

  // --- A new setup: a name, a version, two lines — the second moved above the first with its button.
  await page.locator('[data-setup-add]').click()
  // Empty, Esc closes it; with a name typed a click beside it does nothing and Esc asks first — the second Esc is
  // «Keep editing» (D-574).
  await page.keyboard.press('Escape')
  await dialogClosed(page)
  await page.locator('[data-setup-add]').click()
  await box(page, 'Name').fill(name)
  await page.mouse.click(5, 5)
  await expect(discardPrompt(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(discardPrompt(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(discardPrompt(page)).toHaveCount(0)
  await expect(box(page, 'Name')).toHaveValue(name)
  await box(page, 'Version').fill('1')
  await dialog(page).locator('[data-setup-item-add]').click()
  await box(page, 'Item 1').fill('Price is at the range low')
  await dialog(page).locator('[data-setup-item-add]').click()
  await box(page, 'Item 2').fill('حجم طبق پلن است')
  await dialog(page).locator('[data-setup-item-up]').nth(1).click()
  await expect(box(page, 'Item 1')).toHaveValue('حجم طبق پلن است')
  await dialog(page).locator('[data-setup-save]').click()
  await dialogClosed(page)
  await expect(setupRow(page, `${name} v1`)).toContainText('2 checklist items')

  const first = (await setupsOf(page)).find((setup) => setup.name === name)
  // Ids are given when it is saved, in the order it was saved in: the line he moved up is item 1.
  expect(first?.checklist).toEqual([{ item_id: '1', wording: 'حجم طبق پلن است' }, { item_id: '2', wording: 'Price is at the range low' }])

  // --- It is in the trade form's select at once, with its own checklist; the trade is saved under it.
  await postCard(page, { account_id: accountId, kind: 'TRADE', day: today, body: 'Bought the low', timeframe: null })
  await openDayOf(page, accountId, today)
  await kindRow(page, 'TRADE').getByRole('button', { name: 'Edit' }).click()
  await box(page, 'Play').selectOption({ label: `${name} v1` })
  await expect(dialog(page).locator('[data-review-item]')).toHaveCount(2)
  await box(page, 'حجم طبق پلن است').selectOption({ label: 'Yes' })
  await dialog(page).getByRole('button', { name: 'Save changes' }).click()
  await dialogClosed(page)
  await expect(kindRow(page, 'TRADE').locator('[data-review-line]')).toContainText(`Play ${name} v1`)
})

test('a setup a card names, changed, is saved as a new version', async ({ page }, info) => {
  const name = unique(info, 'BV')
  const made = await setupByApi(page, name)
  // The page reads the lists once as it loads: here while no card names the setup, so the count it holds is the stale one.
  // Each answer's body is read as it comes: `openDayOf` reloads the page, and the browser may drop a body across a reload.
  const lists: SetupInUse[][] = []
  const loaded = page.waitForResponse(async (response) => {
    if (new URL(response.url()).pathname !== '/api/setups') return false
    const list = (await response.json().catch(() => null)) as SetupInUse[] | null
    if (list !== null) lists.push(list)
    return list !== null
  })
  await openDayOf(page, made.accountId, made.today)
  await loaded
  expect(lists[0]?.find((setup) => setup.id === made.id)?.cards).toBe(0)
  const { first } = await tradeUnder(page, made)

  // --- A change to its checklist now says, before it is saved, that it will be a new version — and needs a new label.
  // The page's re-read of the lists is held until the dialog is open (FIELD-3, D-642): the dialog must follow it to the
  // true count, not keep the count it was opened with — the race a loaded machine ran into.
  let release: () => void = () => {}
  const released = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/api/setups', async (route) => {
    await released
    await route.continue()
  })
  await openSettings(page, 'journal')
  await setupRow(page, `${name} v1`).locator('[data-setup-edit]').click()
  release() // and every later read goes straight through: the promise stays resolved
  await expect(dialog(page).locator('[data-setup-new-version]')).toHaveCount(0)
  await box(page, 'Item 2').fill('Price is at the range low, twice')
  await expect(dialog(page).locator('[data-setup-new-version]')).toContainText(`1 card(s) name ${name} v1`)
  await expect(dialog(page).locator('[data-setup-save]')).toHaveText('Save as a new version')
  await expect(dialog(page)).toContainText('Give the new version a label of its own')
  await dialog(page).locator('[data-setup-save]').click()
  await expect(dialog(page)).toBeVisible()
  await box(page, 'Version').fill('2')
  await dialog(page).locator('[data-setup-save]').click()
  await dialogClosed(page)

  await expect(setupRow(page, `${name} v1`)).toHaveCount(1)
  await expect(setupRow(page, `${name} v2`)).toHaveCount(1)
  const versions = (await setupsOf(page)).filter((setup) => setup.name === name)
  expect(versions.map((setup) => [setup.version, setup.cards, setup.checklist.map((item) => item.wording)])).toEqual([
    ['1', 1, ['حجم طبق پلن است', 'Price is at the range low']],
    ['2', 0, ['حجم طبق پلن است', 'Price is at the range low, twice']],
  ])
  expect(first.cards, 'the trade names it').toBe(1)
  expect(versions[0]).toEqual(first)
  // The same question kept its id across the two versions.
  expect(versions[1]?.checklist.map((item) => item.item_id)).toEqual(['1', '2'])
})

test('a version retired after a newer one leaves the picker and stays on its card, untouched', async ({ page }, info) => {
  const name = unique(info, 'BR')
  const made = await setupByApi(page, name)
  const { accountId, today } = made
  const { first, trade } = await tradeUnder(page, made)
  const [one, two] = first.checklist
  if (one === undefined || two === undefined) throw new Error('the setup has its two lines')
  // The list orders one name's versions by when each was made, to the second: the second is made in a later one, as his is.
  await expect.poll(() => Math.floor(Date.now() / 1000)).toBeGreaterThan(Date.parse(first.created_at) / 1000)
  const changed = await page.request.put(`/api/setups/${first.id}`, { data: inputOf(name, '2', [one, { ...two, wording: `${LINES[1]}, twice` }]) })
  expect(await changed.json()).toMatchObject({ setup: { name, version: '2' } })
  await openSettings(page, 'journal')

  // --- Retiring the old one is confirmed with the true count, and leaves it on the card that names it.
  await setupRow(page, `${name} v1`).locator('[data-setup-retire]').click()
  await expect(dialog(page)).toContainText('stays on the 1 card(s) that name it')
  await dialog(page).locator('[data-setup-retire-confirm]').click()
  await dialogClosed(page)
  await expect(setupRow(page, `${name} v1`)).toHaveAttribute('data-setup-state', 'retired')
  await expect(setupRow(page, `${name} v1`).locator('[data-setup-retire]')).toHaveCount(0)

  await openDayOf(page, accountId, today)
  await expect(kindRow(page, 'TRADE').locator('[data-review-line]')).toContainText(`Play ${name} v1`)
  // Its own form still offers the retired version it names — and the version after it; a card that names neither is
  // offered only the one he still trades.
  await kindRow(page, 'TRADE').getByRole('button', { name: 'Edit' }).click()
  await expect(box(page, 'Play')).toHaveValue(first.id)
  await expect(box(page, 'حجم طبق پلن است')).toHaveValue('YES')
  await expect(box(page, 'Play').locator('option').filter({ hasText: name })).toHaveText([`${name} v1`, `${name} v2`])
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)

  const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { cards: { id: string; setup_id: string | null; checklist_answers: unknown }[] }
  expect(day.cards.find((card) => card.id === trade.id)).toMatchObject({ setup_id: first.id, checklist_answers: { 1: 'YES' } })
  const other = await postCard(page, { account_id: accountId, kind: 'TRADE', day: today, body: 'Another', timeframe: null })
  await page.reload()
  await expect(kindRow(page, 'TRADE')).toHaveCount(2)
  await kindRow(page, 'TRADE').nth(1).getByRole('button', { name: 'Edit' }).click()
  await expect(box(page, 'Play')).toHaveValue('')
  await expect(box(page, 'Play').locator('option').filter({ hasText: name })).toHaveText([`${name} v2`])
  expect(other.id).not.toBe(trade.id)
})

test('an AI is named from a note’s form, renamed on the Settings page and on its card with it, hidden, and deleted only when unused', async ({ page }, info) => {
  const { today } = todayAndYesterday()
  const name = unique(info, 'Gem')
  const spare = unique(info, 'Spare')
  const accountId = await accountByApi(page, `Sources ${name}`, NO_RULES)
  const written = await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'Asked for a second read.' })
  await openDayOf(page, accountId, today)

  // --- The note's form: "Written by" AI opens the list — the two seeded sources — and "Add new…" names a third here.
  await kindRow(page, 'NOTE').getByRole('button', { name: 'Edit' }).click()
  await box(page, 'Written by').selectOption({ label: 'AI' })
  await expect(box(page, 'AI name').locator('option').filter({ hasText: /^(Claude|ChatGPT)$/ })).toHaveText(['ChatGPT', 'Claude'])
  await expect(box(page, 'AI name')).toHaveValue('')
  await box(page, 'AI name').selectOption({ label: 'Add new…' })
  await box(page, 'New AI name').fill(name)
  await dialog(page).locator('[data-author-add]').click()
  // The box is gone and the new source is the one chosen: nothing else he typed in the form was touched.
  await expect(box(page, 'New AI name')).toHaveCount(0)
  const added = (await sourcesOf(page)).find((source) => source.name === name)
  await expect(box(page, 'AI name')).toHaveValue(added?.id ?? 'not added')
  await dialog(page).getByRole('button', { name: 'Save changes' }).click()
  await dialogClosed(page)
  await expect(kindRow(page, 'NOTE').locator('[data-author-badge]')).toHaveText(`AI · ${name}`)

  // A name already there, whatever its capitals, is refused beside the box, and what he typed stays.
  await kindRow(page, 'NOTE').getByRole('button', { name: 'Edit' }).click()
  await box(page, 'AI name').selectOption({ label: 'Add new…' })
  await box(page, 'New AI name').fill('claude')
  await dialog(page).locator('[data-author-add]').click()
  await expect(dialog(page)).toContainText('There is already a source named Claude')
  await expect(box(page, 'New AI name')).toHaveValue('claude')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)

  // --- Settings: renaming the source renames it on the card, with no card written.
  await openSettings(page, 'journal')
  await sourceRow(page, name).locator('[data-ai-source-rename]').click()
  await sourceRow(page, '').locator('[data-ai-source-name]').fill(`${name} Pro`)
  await page.keyboard.press('Enter')
  await expect(sourceRow(page, `${name} Pro`)).toHaveCount(1)
  // In use: it says so, and its delete is not offered.
  await expect(sourceRow(page, `${name} Pro`).locator('[data-ai-source-in-use]')).toContainText('Named on 1 card(s)')
  await expect(sourceRow(page, `${name} Pro`).locator('[data-ai-source-delete]')).toBeDisabled()

  await openDayOf(page, accountId, today)
  await expect(kindRow(page, 'NOTE').locator('[data-author-badge]')).toHaveText(`AI · ${name} Pro`)
  const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { cards: { id: string; author_source_id: string | null }[] }
  expect(day.cards.find((card) => card.id === written.id)?.author_source_id).toBe(added?.id)

  // --- Hidden, it leaves a new card's select and stays on the card that names it — whose own form still offers it.
  await openSettings(page, 'journal')
  await sourceRow(page, `${name} Pro`).locator('[data-ai-source-hide]').click()
  await expect(sourceRow(page, `${name} Pro`)).toHaveAttribute('data-ai-source-state', 'hidden')
  await openDayOf(page, accountId, today)
  await expect(kindRow(page, 'NOTE').locator('[data-author-badge]')).toHaveText(`AI · ${name} Pro`)
  await kindRow(page, 'NOTE').getByRole('button', { name: 'Edit' }).click()
  await expect(box(page, 'AI name')).toHaveValue(added?.id ?? 'not added')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)
  await page.getByRole('button', { name: 'Note, shortcut 5' }).click()
  await box(page, 'Written by').selectOption({ label: 'AI' })
  await expect(box(page, 'AI name').locator('option').filter({ hasText: name })).toHaveCount(0)
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)

  // --- A source no card names is added on the page, and deleted after one confirmation.
  await openSettings(page, 'journal')
  const adder = page.locator('[data-ai-source-add]')
  await adder.getByLabel('New AI name').fill(spare)
  await adder.getByRole('button', { name: 'Add' }).click()
  await expect(sourceRow(page, spare)).toHaveCount(1)
  await sourceRow(page, spare).locator('[data-ai-source-delete]').click()
  await expect(dialog(page)).toContainText('No card names it')
  await dialog(page).locator('[data-ai-source-delete-confirm]').click()
  await dialogClosed(page)
  await expect(sourceRow(page, spare)).toHaveCount(0)
  expect((await sourcesOf(page)).some((source) => source.name === spare)).toBe(false)
})
