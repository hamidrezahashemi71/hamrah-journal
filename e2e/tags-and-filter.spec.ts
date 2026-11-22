import { expect, test, type Page } from '@playwright/test'

import { accountByApi, openDayOf } from './account-api.ts'
import { goldPlan, postCard, todayAndYesterday } from './journal-api.ts'
import { openSettings } from './helpers.ts'

/**
 * **His own tags, ★ and the day's filter** (FIELD-1D, D-593…D-598), against the real server: a tag made in Settings,
 * put on a card from its «…» menu and shown as a chip on the folded card; a star that is not a card edit; and the
 * filter — kind × tag × ★, «N of M», remembered across a reload and a day change, a card he just wrote kept on screen,
 * and the server's own reads of the day never filtered. One spec, by scope-warden's cut: no theme or viewport matrix.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

async function tag(page: Page, accountId: string, name: string, colour = 'jade', emoji: string | null = null): Promise<string> {
  const response = await page.request.post(`/api/accounts/${accountId}/tags`, { data: { name, colour, emoji } })
  expect(response.status(), await response.text()).toBe(201)
  return ((await response.json()) as { id: string }).id
}
const cardRow = (page: Page, body: string) => page.locator('li').filter({ has: page.locator('article') }).filter({ hasText: body })

test('a tag made in Settings goes on a card from its «…» menu, shows folded, and ★ is no card edit', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Tags', NO_RULES)
  const note = await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'London open, waiting.' })

  await openSettings(page, 'journal', accountId)
  const section = page.locator('[data-settings="tags"]')
  const add = section.locator('[data-tag-add]')
  await add.locator('[data-tag-name]').fill('news')
  await add.locator('[data-tag-emoji]').fill('📰')
  await add.locator('[data-tag-colour]').selectOption('blue')
  await add.getByRole('button', { name: 'Add tag' }).click()
  await expect(section.locator('[data-tag-row="news"]')).toContainText('📰 news')
  // A name once per account, whatever its capitals — said before any request.
  await add.locator('[data-tag-name]').fill('NEWS')
  await add.getByRole('button', { name: 'Add tag' }).click()
  await expect(add.getByRole('alert')).toContainText('There is already a tag with that name')

  await openDayOf(page, accountId, today)
  const row = cardRow(page, 'London open')
  const before = (await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { cards: { updated_at: string }[] }
  await row.locator('[data-card-menu]').click()
  const menu = page.locator('[data-card-menu-content]')
  await menu.locator('[data-tag-option="news"]').click()
  // The tick saves at once and leaves the menu open; Esc closes it.
  await expect(menu).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  // A day opens folded: the chip is on the folded card's header.
  await expect(row.locator('[data-card-tags] [data-tag="news"]')).toContainText('📰 news')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await row.locator('[data-card-star]').click()
  await expect(row.locator('[data-card-star]')).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(row.locator('[data-card-star]')).toHaveAttribute('data-card-star', 'on')
  await expect(row.locator('[data-tag="news"]')).toBeVisible()
  const after = (await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { cards: { id: string; updated_at: string }[] }
  expect(after.cards.find((card) => card.id === note.id)?.updated_at).toBe(before.cards[0]?.updated_at)
})

test('the emoji box: a press opens it, a search by name, a press fills the field and gives the focus back; Esc, Enter, «No emoji», a press outside — and nothing leaves the journal (UX-11 item 21)', async ({ page }) => {
  const accountId = await accountByApi(page, 'Tag emoji', NO_RULES)
  await tag(page, accountId, 'kept')
  const outside: string[] = []
  page.on('request', (request) => { if (!['127.0.0.1', 'localhost'].includes(new URL(request.url()).hostname)) outside.push(request.url()) })
  await openSettings(page, 'journal', accountId)
  const section = page.locator('[data-settings="tags"]')
  const add = section.locator('[data-tag-add]')
  const field = add.locator('[data-tag-emoji]')
  const box = add.locator('[data-emoji-box]')
  await add.locator('[data-tag-name]').fill('bulls')

  await field.click()
  await expect(box).toBeVisible()
  await expect(field).toHaveAttribute('aria-expanded', 'true')
  await box.locator('[data-emoji-search]').fill('bull')
  await expect(box.locator('[data-emoji]')).toHaveCount(2)
  await box.getByRole('button', { name: 'ox', exact: true }).click()
  await expect(box).toHaveCount(0)
  await expect(field).toHaveValue('🐂')
  await expect(field).toBeFocused()
  await expect(box, 'the focus coming back does not open it again').toHaveCount(0)

  // Esc closes it and changes nothing; the focus is the field's again.
  await field.click()
  await box.locator('[data-emoji-search]').fill('news')
  await page.keyboard.press('Escape')
  await expect(box).toHaveCount(0)
  await expect(field).toHaveValue('🐂')
  await expect(field).toBeFocused()

  // Enter in the search takes the first match — and never saves the tag form under it.
  await field.click()
  await box.locator('[data-emoji-search]').fill('news')
  await page.keyboard.press('Enter')
  await expect(field).toHaveValue('📰')
  await expect(section.locator('[data-tag-row="bulls"]')).toHaveCount(0)

  // «No emoji» empties the field; a press outside closes the box.
  await field.click()
  await box.getByRole('button', { name: 'No emoji', exact: true }).click()
  await expect(field).toHaveValue('')
  await field.click()
  await expect(box).toBeVisible()
  await page.locator('body').click({ position: { x: 1, y: 1 } })
  await expect(box).toHaveCount(0)

  // In the pencil's edit row too — and the box's Esc is the box's: the edit stays open until a second Esc.
  await section.locator('[data-tag-row="kept"] [data-tag-rename]').click()
  const edit = section.locator('[data-tag-edit]')
  await edit.locator('[data-tag-emoji]').click()
  await expect(edit.locator('[data-emoji-box]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(edit.locator('[data-emoji-box]')).toHaveCount(0)
  await expect(edit).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(edit).toHaveCount(0)

  expect(outside, "the emoji are the journal's own: no request leaves it").toEqual([])
})

test('the filter: kind × tag × ★, «N of M», kept across a reload and a day — and the server still reads every card', async ({ page }) => {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Filter', NO_RULES)
  const news = await tag(page, accountId, 'news')
  const plan = await postCard(page, { account_id: accountId, kind: 'PLAN', day: today, body: 'Plan the open.' })
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'Note one.' })
  const second = await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'Note two.' })
  await page.request.put(`/api/cards/${plan.id}/tags`, { data: { tag_ids: [news] } })
  await page.request.put(`/api/cards/${second.id}/starred`, { data: { starred: true } })
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: yesterday, body: 'Yesterday.' })

  await openDayOf(page, accountId, today)
  const button = page.locator('[data-card-filter]')
  await expect(button).toHaveAttribute('data-card-filter', 'off')
  await button.click()
  const panel = page.locator('[data-filter-panel]')
  await panel.locator('[data-filter-kind="NOTE"]').check()
  await expect(page.locator('[data-filter-count]')).toHaveText('2 of 3')
  await expect(cardRow(page, 'Plan the open.')).toHaveCount(0)
  // AND across groups: notes that are starred.
  await panel.locator('[data-filter-starred]').check()
  await expect(page.locator('[data-filter-count]')).toHaveText('1 of 3')
  await expect(cardRow(page, 'Note two.')).toHaveCount(1)
  // OR within a group: a note, or a card tagged «news» — with the star dropped.
  await panel.locator('[data-filter-starred]').uncheck()
  await panel.locator('[data-filter-kind="NOTE"]').uncheck()
  await panel.locator('[data-filter-tag="news"]').check()
  await panel.locator('[data-filter-untagged]').check()
  await expect(page.locator('[data-filter-count]')).toHaveText('3 of 3')
  await panel.locator('[data-filter-untagged]').uncheck()
  await expect(page.locator('[data-filter-count]')).toHaveText('1 of 3')
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)

  // Remembered by this browser: a reload and another day keep it.
  const requests: string[] = []
  page.on('request', (request) => { if (request.url().includes('/api/')) requests.push(request.url()) })
  await page.reload()
  await expect(page.locator('[data-filter-count]')).toHaveText('1 of 3')
  await expect(cardRow(page, 'Note one.')).toHaveCount(0)
  // The server's reads of the day carry no filter — the day read answers every card the page then hides.
  const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { cards: unknown[] }
  expect(day.cards).toHaveLength(3)
  expect(requests.filter((url) => /filter|tag_ids|starred=/.test(new URL(url).search))).toEqual([])
  await openDayOf(page, accountId, yesterday)
  await expect(page.locator('[data-card-filter]')).toHaveAttribute('data-card-filter', 'on')
  await expect(page.locator('[data-filter-count]')).toHaveText('0 of 1')

  await openDayOf(page, accountId, today)
  await page.locator('[data-card-filter]').click()
  await page.locator('[data-filter-clear]').click()
  await expect(page.locator('[data-card-filter]')).toHaveAttribute('data-card-filter', 'off')
  await expect(page.locator('[data-filter-count]')).toHaveCount(0)
})

test('«Open plans» is one choice of the kinds; a box adds and stays, a name keeps its choice alone and closes; Esc and a press outside close it (UX-11 items 9, 10)', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Filter open plans', NO_RULES)
  const open = await postCard(page, { ...goldPlan(accountId, today, 439_600, 10), body: 'Still open.' })
  const aside = await postCard(page, { ...goldPlan(accountId, today, 439_600, 10), body: 'Set aside.' })
  expect((await page.request.post(`/api/cards/${aside.id}/withdrawal`)).status()).toBe(201)
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'A note.' })
  await openDayOf(page, accountId, today)

  const button = page.locator('[data-card-filter]')
  const panel = page.locator('[data-filter-panel]')
  const count = page.locator('[data-filter-count]')
  await button.click()
  // A box adds its choice, and the panel stays for another: the plans still open — not the one set aside.
  await panel.locator('[data-filter-open-plans]').check()
  await expect(panel).toBeVisible()
  await expect(count).toHaveText('1 of 3')
  // A folded plan shows its figures, not its words: found by its id.
  await expect(page.locator(`[data-card-id="${open.id}"]`)).toHaveCount(1)
  await expect(page.locator(`[data-card-id="${aside.id}"]`)).toHaveCount(0)
  // One choice of the kinds' group: OR with a kind.
  await panel.locator('[data-filter-kind="NOTE"]').check()
  await expect(count).toHaveText('2 of 3')

  // A press outside closes it; the filter holds.
  await page.locator('body').click({ position: { x: 1, y: 1 } })
  await expect(panel).toHaveCount(0)
  await expect(count).toHaveText('2 of 3')

  // A name keeps that choice alone and closes the panel, «Filter» focused again.
  await button.click()
  await panel.getByRole('button', { name: 'Only Open plans', exact: true }).click()
  await expect(panel).toHaveCount(0)
  await expect(button).toBeFocused()
  await expect(count).toHaveText('1 of 3')
  await button.click()
  await expect(panel.locator('[data-filter-open-plans]')).toBeChecked()
  await expect(panel.locator('[data-filter-kind="NOTE"]')).not.toBeChecked()

  // Esc closes it with the focus anywhere — here on «Filter» itself — and hands the focus back.
  await expect(button).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(button).toBeFocused()
})

test('a card written while the filter would hide it stays on screen, faint, until the filter changes', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Filter kept', NO_RULES)
  await postCard(page, { account_id: accountId, kind: 'PLAN', day: today, body: 'The plan.' })
  await openDayOf(page, accountId, today)
  await page.locator('[data-card-filter]').click()
  await page.locator('[data-filter-kind="PLAN"]').check()
  await page.keyboard.press('Escape')

  await page.locator('body').click({ position: { x: 1, y: 1 } })
  await page.keyboard.press('5')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Note').fill('Written under the filter.')
  await page.keyboard.press('Control+Enter')
  await expect(dialog).toHaveCount(0)
  const kept = cardRow(page, 'Written under the filter.')
  await expect(kept).toHaveAttribute('data-filter-kept', '')
  await expect(page.locator('[data-filter-count]')).toHaveText('2 of 2')

  // Another tick takes the baseline again: now it is hidden like any card that does not match.
  await page.locator('[data-card-filter]').click()
  await page.locator('[data-filter-starred]').check()
  await page.locator('[data-filter-starred]').uncheck()
  await expect(kept).toHaveCount(0)
  await expect(page.locator('[data-filter-count]')).toHaveText('1 of 2')
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 800 } })

  test('the «…» menu opens inside the screen', async ({ page }) => {
    const { today } = todayAndYesterday()
    const accountId = await accountByApi(page, 'Tags phone', NO_RULES)
    await tag(page, accountId, 'a-rather-long-tag-na')
    await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'On the phone.' })
    await openDayOf(page, accountId, today)
    await cardRow(page, 'On the phone.').locator('[data-card-menu]').click()
    const box = await page.locator('[data-card-menu-content]').boundingBox()
    expect(box).not.toBeNull()
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0)
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390)
  })
})
