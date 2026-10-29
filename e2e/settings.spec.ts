import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'

import type { AiSourceInUse } from '../shared/schemas/ai-source.ts'
import type { SetupInUse } from '../shared/schemas/setup.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { dialogClosed, discardPrompt, openSettings } from './helpers.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'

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
const rowOf = (page: Page, text: string): Locator => page.locator('ol > li').filter({ hasText: text })

/** A name no other test, project or retry of this run has used — a setup's name is at most 24 characters, a source's too. */
function unique(info: TestInfo, stem: string): string {
  return `${stem}${info.project.name === 'e2e' ? 'a' : 'b'}${String(info.retry)}${String(Date.now() % 100_000)}`
}

const setupRow = (page: Page, title: string): Locator => page.locator('[data-settings="setups"] [data-setup]').filter({ hasText: title })
const sourceRow = (page: Page, name: string): Locator => page.locator('[data-settings="ai-sources"] [data-ai-source]').filter({ hasText: name })
const setupsOf = async (page: Page): Promise<SetupInUse[]> => (await (await page.request.get('/api/setups')).json()) as SetupInUse[]
const sourcesOf = async (page: Page): Promise<AiSourceInUse[]> => (await (await page.request.get('/api/ai-sources')).json()) as AiSourceInUse[]

test('a setup is defined, used on a trade, changed into a new version without touching the old card, and retired', async ({ page }, info) => {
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
  const builtIn = setupRow(page, 'No setup (discretionary)')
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
  const trade = await postCard(page, { account_id: accountId, kind: 'TRADE', day: today, body: 'Bought the low', timeframe: null })
  await openDayOf(page, accountId, today)
  await rowOf(page, '#trade').getByRole('button', { name: 'Edit' }).click()
  await box(page, 'Setup').selectOption({ label: `${name} v1` })
  await expect(dialog(page).locator('[data-review-item]')).toHaveCount(2)
  await box(page, 'حجم طبق پلن است').selectOption({ label: 'Yes' })
  await dialog(page).getByRole('button', { name: 'Save changes' }).click()
  await dialogClosed(page)
  await expect(rowOf(page, '#trade').locator('[data-review-line]')).toContainText(`Setup ${name} v1`)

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
  expect(versions[0]).toEqual(first === undefined ? undefined : { ...first, cards: 1 })
  // The same question kept its id across the two versions.
  expect(versions[1]?.checklist.map((item) => item.item_id)).toEqual(['1', '2'])

  // --- Retiring the old one is confirmed with the true count, and leaves it on the card that names it.
  await setupRow(page, `${name} v1`).locator('[data-setup-retire]').click()
  await expect(dialog(page)).toContainText('stays on the 1 card(s) that name it')
  await dialog(page).locator('[data-setup-retire-confirm]').click()
  await dialogClosed(page)
  await expect(setupRow(page, `${name} v1`)).toHaveAttribute('data-setup-state', 'retired')
  await expect(setupRow(page, `${name} v1`).locator('[data-setup-retire]')).toHaveCount(0)

  await openDayOf(page, accountId, today)
  await expect(rowOf(page, '#trade').locator('[data-review-line]')).toContainText(`Setup ${name} v1`)
  // Its own form still offers the retired version it names — and the version after it; a card that names neither is
  // offered only the one he still trades.
  await rowOf(page, '#trade').getByRole('button', { name: 'Edit' }).click()
  await expect(box(page, 'Setup')).toHaveValue(first?.id ?? '')
  await expect(box(page, 'حجم طبق پلن است')).toHaveValue('YES')
  await expect(box(page, 'Setup').locator('option').filter({ hasText: name })).toHaveText([`${name} v1`, `${name} v2`])
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)

  const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { cards: { id: string; setup_id: string | null; checklist_answers: unknown }[] }
  expect(day.cards.find((card) => card.id === trade.id)).toMatchObject({ setup_id: first?.id, checklist_answers: { 1: 'YES' } })
  const other = await postCard(page, { account_id: accountId, kind: 'TRADE', day: today, body: 'Another', timeframe: null })
  await page.reload()
  await expect(page.locator('ol > li').filter({ hasText: '#trade' })).toHaveCount(2)
  await page.locator('ol > li').filter({ hasText: '#trade' }).nth(1).getByRole('button', { name: 'Edit' }).click()
  await expect(box(page, 'Setup')).toHaveValue('')
  await expect(box(page, 'Setup').locator('option').filter({ hasText: name })).toHaveText([`${name} v2`])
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
  await rowOf(page, '#note').getByRole('button', { name: 'Edit' }).click()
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
  await expect(rowOf(page, '#note').locator('[data-author-badge]')).toHaveText(`AI · ${name}`)

  // A name already there, whatever its capitals, is refused beside the box, and what he typed stays.
  await rowOf(page, '#note').getByRole('button', { name: 'Edit' }).click()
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
  await expect(rowOf(page, '#note').locator('[data-author-badge]')).toHaveText(`AI · ${name} Pro`)
  const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { cards: { id: string; author_source_id: string | null }[] }
  expect(day.cards.find((card) => card.id === written.id)?.author_source_id).toBe(added?.id)

  // --- Hidden, it leaves a new card's select and stays on the card that names it — whose own form still offers it.
  await openSettings(page, 'journal')
  await sourceRow(page, `${name} Pro`).locator('[data-ai-source-hide]').click()
  await expect(sourceRow(page, `${name} Pro`)).toHaveAttribute('data-ai-source-state', 'hidden')
  await openDayOf(page, accountId, today)
  await expect(rowOf(page, '#note').locator('[data-author-badge]')).toHaveText(`AI · ${name} Pro`)
  await rowOf(page, '#note').getByRole('button', { name: 'Edit' }).click()
  await expect(box(page, 'AI name')).toHaveValue(added?.id ?? 'not added')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)
  await page.getByRole('button', { name: '#note, shortcut 5' }).click()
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
