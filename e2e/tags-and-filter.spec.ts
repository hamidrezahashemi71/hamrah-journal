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
  // The pick saves at once and closes the menu — one tag a visit (UX-13 item 1, his ruling; the old "stays open, Esc closes
  // it" replaced, not loosened).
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

/*
 * **The filter's one case, split at its own "and"s** (FLAKY-3, his ruling of 2026-11-17: test code only, every assertion at
 * full strength, no timeout raised). It ran 11.3 s alone, 22.1 s in a four-shard gate and past its 30 s in the next — one
 * page load and four reloads at 4–5 s each under the gate's load (BATCH 7's second gate). Now four, each with its own
 * account and the same five cards: the choices; kept across a reload, the server's reads unfiltered; kept across a day;
 * cleared. The last three reach "the filter on" through its own strip (`filterByNews`), as his presses would.
 */
async function filterDay(page: Page, name: string): Promise<{ accountId: string; today: string; yesterday: string }> {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, name, NO_RULES)
  const news = await tag(page, accountId, 'news')
  const plan = await postCard(page, { account_id: accountId, kind: 'PLAN', day: today, body: 'Plan the open.' })
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'Note one.' })
  const second = await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'Note two.' })
  await page.request.put(`/api/cards/${plan.id}/tags`, { data: { tag_ids: [news] } })
  await page.request.put(`/api/cards/${second.id}/starred`, { data: { starred: true } })
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: yesterday, body: 'Yesterday.' })
  return { accountId, today, yesterday }
}

/** «news» alone, chosen in the strip behind «برچسب» — the filter the first case ends on: the tagged plan, 1 of 3. */
async function filterByNews(page: Page): Promise<void> {
  const panel = page.locator('[data-filter-panel]')
  await page.locator('[data-card-filter]').click()
  await panel.locator('[data-filter-tags]').click()
  await panel.locator('[data-filter-tag="news"]').click()
  await expect(panel).toHaveCount(0)
  await expect(page.locator('[data-filter-count]')).toHaveText('1 of 3')
}

test('the filter: kind × tag × ★ and «N of M» — one choice per open, AND across groups, OR within one', async ({ page }) => {
  const { accountId, today } = await filterDay(page, 'Filter')

  await openDayOf(page, accountId, today)
  const button = page.locator('[data-card-filter]')
  await expect(button).toHaveAttribute('data-card-filter', 'off')
  await button.click()
  const panel = page.locator('[data-filter-panel]')
  // One choice per open (UX-12 item 9, his ruling (a)): each box ticked closes the strip, and the next is a second open.
  const choose = async (box: string): Promise<void> => {
    if (await panel.count() === 0) await button.click()
    await panel.locator(box).click()
    await expect(panel).toHaveCount(0)
  }
  await choose('[data-filter-kind="NOTE"]')
  await expect(page.locator('[data-filter-count]')).toHaveText('2 of 3')
  await expect(cardRow(page, 'Plan the open.')).toHaveCount(0)
  // AND across groups: notes that are starred.
  await choose('[data-filter-starred]')
  await expect(page.locator('[data-filter-count]')).toHaveText('1 of 3')
  await expect(cardRow(page, 'Note two.')).toHaveCount(1)
  // OR within a group: a note, or a card tagged «news» — with the star dropped. The tags are behind their press.
  await choose('[data-filter-starred]')
  await choose('[data-filter-kind="NOTE"]')
  await expect(button).toHaveAttribute('data-card-filter', 'off')
  await button.click()
  await expect(panel.locator('[data-filter-tag="news"]')).toHaveCount(0)
  await panel.locator('[data-filter-tags]').click()
  await choose('[data-filter-tag="news"]')
  // A tag chosen: the strip opens with its tags shown, so a chosen chip is never hidden.
  await choose('[data-filter-untagged]')
  await expect(page.locator('[data-filter-count]')).toHaveText('3 of 3')
  await choose('[data-filter-untagged]')
  await expect(page.locator('[data-filter-count]')).toHaveText('1 of 3')
})

test('the filter is kept across a reload — and the server still reads every card', async ({ page }) => {
  const { accountId, today } = await filterDay(page, 'Filter reload')
  await openDayOf(page, accountId, today)
  await filterByNews(page)

  // Remembered by this browser: a reload keeps it.
  const requests: string[] = []
  page.on('request', (request) => { if (request.url().includes('/api/')) requests.push(request.url()) })
  await page.reload()
  await expect(page.locator('[data-filter-count]')).toHaveText('1 of 3')
  await expect(cardRow(page, 'Note one.')).toHaveCount(0)
  // The server's reads of the day carry no filter — the day read answers every card the page then hides.
  const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { cards: unknown[] }
  expect(day.cards).toHaveLength(3)
  expect(requests.filter((url) => /filter|tag_ids|starred=/.test(new URL(url).search))).toEqual([])
})

test('the filter is kept across a day', async ({ page }) => {
  const { accountId, today, yesterday } = await filterDay(page, 'Filter day')
  await openDayOf(page, accountId, today)
  await filterByNews(page)

  // Remembered by this browser: another day keeps it.
  await openDayOf(page, accountId, yesterday)
  await expect(page.locator('[data-card-filter]')).toHaveAttribute('data-card-filter', 'on')
  await expect(page.locator('[data-filter-count]')).toHaveText('0 of 1')
})

test('the filter cleared: clearing is a choice, and off it offers nothing to clear', async ({ page }) => {
  const { accountId, today } = await filterDay(page, 'Filter clear')
  const panel = page.locator('[data-filter-panel]')
  await openDayOf(page, accountId, today)
  await filterByNews(page)

  await page.locator('[data-card-filter]').click()
  await page.locator('[data-filter-clear]').click()
  await expect(panel).toHaveCount(0) // clearing is a choice too
  await expect(page.locator('[data-card-filter]')).toHaveAttribute('data-card-filter', 'off')
  await expect(page.locator('[data-filter-count]')).toHaveCount(0)
  // Off, it offers nothing to clear.
  await page.locator('[data-card-filter]').click()
  await expect(panel).toBeVisible()
  await expect(page.locator('[data-filter-clear]')).toHaveCount(0)
})

/*
 * **Its claim "a box adds and stays" is reversed by his ruling of 2026-11-23 14:51** (UX-12 item 9 (a), amending D-1070): a box closes the
 * strip as a name does. Everything else it held stands. Red-proof, this file alone: the old «stays» — red.
 */
test('«Open plans» is one choice of the kinds; a box adds and closes, a name keeps its choice alone and closes; Esc and a press outside close it (UX-11 items 9, 10; UX-12 item 9)', async ({ page }) => {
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
  // A box adds its choice and closes the strip, «Filter» focused again: the plans still open — not the one set aside.
  await panel.locator('[data-filter-open-plans]').click()
  await expect(panel).toHaveCount(0)
  await expect(button).toBeFocused()
  await expect(count).toHaveText('1 of 3')
  // A folded plan shows its figures, not its words: found by its id.
  await expect(page.locator(`[data-card-id="${open.id}"]`)).toHaveCount(1)
  await expect(page.locator(`[data-card-id="${aside.id}"]`)).toHaveCount(0)
  // One choice of the kinds' group: OR with a kind — a second choice, a second open.
  await button.click()
  await panel.locator('[data-filter-kind="NOTE"]').click()
  await expect(panel).toHaveCount(0)
  await expect(count).toHaveText('2 of 3')

  // A press outside closes it; the filter holds.
  await button.click()
  await expect(panel).toBeVisible()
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

  // An icon pointed at, its tooltip open, costs no second Esc; and an Esc from another control closes the panel without
  // pulling the focus away from that control (the review's two findings, D-1070).
  await button.click()
  const other = page.getByRole('button', { name: 'Unfold all', exact: true })
  await other.hover()
  await other.focus()
  await expect(page.locator('[data-tooltip]').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(other).toBeFocused()
})

test('a card written while the filter would hide it stays on screen, faint, until the filter changes', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Filter kept', NO_RULES)
  await postCard(page, { account_id: accountId, kind: 'PLAN', day: today, body: 'The plan.' })
  await openDayOf(page, accountId, today)
  await page.locator('[data-card-filter]').click()
  await page.locator('[data-filter-kind="PLAN"]').click()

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
  await page.locator('[data-filter-starred]').click()
  await page.locator('[data-card-filter]').click()
  await page.locator('[data-filter-starred]').click()
  await expect(kept).toHaveCount(0)
  await expect(page.locator('[data-filter-count]')).toHaveText('1 of 2')
})

/**
 * **The strip is small, and a filtered day says so as he scrolls** (UX-12 item 9, his rulings (b) and (c)): two rows of chips at 1280 and
 * four at most at 390, inside the screen; the line is there only while a filter is on, stays under the top bar 2,000 px down the
 * day, keeps «N of M» and × in view however long its names are, and × ends the filter. Red-proofs, this file alone: the line
 * drawn with the filter off; the line outside the sticky bar; the line on no row of its own; its names pushing the
 * count out; the tags shown as the strip opens (its height) — each red.
 */
test('the strip is small; while a filter is on one line says so and stays in view as the day scrolls, and × ends it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Filter line', NO_RULES)
  const tagIds: string[] = []
  for (let n = 1; n <= 11; n += 1) tagIds.push(await tag(page, accountId, `a-tag-of-his-${String(n)}`))
  for (let n = 1; n <= 12; n += 1) {
    const { id } = await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: Array.from({ length: 14 }, (_unused, line) => `Note ${String(n)}, line ${String(line)}`).join('\n') })
    await page.request.put(`/api/cards/${id}/tags`, { data: { tag_ids: tagIds.slice(0, 2) } })
  }
  await postCard(page, { account_id: accountId, kind: 'PLAN', day: today, body: 'The plan.' })
  await openDayOf(page, accountId, today)
  await page.locator('[data-unfold-all]').click()

  const [button, panel, line] = [page.locator('[data-card-filter]'), page.locator('[data-filter-panel]'), page.locator('[data-filter-line]')]
  const bar = page.locator('[data-day-controls]')
  const heightOf = async (locator: typeof bar): Promise<number> => (await locator.boundingBox())?.height ?? 0
  const plain = await heightOf(bar)
  await expect(line).toHaveCount(0)
  await button.click()
  expect(await heightOf(panel), 'two rows of chips, at most').toBeLessThanOrEqual(72)
  const inside = async (width: number): Promise<void> => {
    const box = await panel.boundingBox()
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0)
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width)
  }
  await inside(1280)
  await panel.locator('[data-filter-kind="NOTE"]').click()
  await expect(line).toContainText('Filtered: Note')
  await expect(line.locator('[data-filter-count]')).toHaveText('12 of 13')
  expect(await heightOf(bar), 'the bar is taller by one quiet line').toBeGreaterThan(plain)
  // A row of its own, the bar's whole width, under every control of it.
  expect(await bar.evaluate((element) => {
    const own = element.querySelector(':scope > [data-filter-line]')?.getBoundingClientRect()
    const others = [...element.children].filter((child) => !child.matches('[data-filter-line]')).map((child) => child.getBoundingClientRect().bottom)
    return own === undefined ? null : { under: own.top >= Math.max(...others), whole: Math.round(own.width) === element.clientWidth }
  })).toEqual({ under: true, whole: true })

  await page.mouse.wheel(0, 2_000)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(1_000)
  const inView = async (height: number): Promise<void> => {
    for (const part of [line, line.locator('[data-filter-count]'), line.locator('[data-filter-line-clear]')]) {
      const box = await part.boundingBox()
      const width = page.viewportSize()?.width ?? 0
      expect(box).not.toBeNull()
      if (box === null) continue
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.y + box.height).toBeLessThanOrEqual(height)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      // Seen, not only placed: nothing sticky is drawn over its middle.
      expect(await part.evaluate((element) => {
        const { left, top, width: across, height: down } = element.getBoundingClientRect()
        const hit = document.elementFromPoint(left + across / 2, top + down / 2)
        return hit !== null && (element.contains(hit) || hit.contains(element))
      }), 'nothing is drawn over it').toBe(true)
    }
  }
  await inView(720)

  // At 390, with long names: the names are clipped, the count and × are not.
  await page.setViewportSize({ width: 390, height: 720 })
  await page.evaluate(() => { window.scrollTo(0, 0) })
  await button.click()
  expect(await heightOf(panel), 'four rows of chips, at most').toBeLessThanOrEqual(144)
  await inside(390)
  await panel.locator('[data-filter-tags]').click()
  await expect(panel.locator('[data-filter-tag]')).toHaveCount(11)
  await panel.locator('[data-filter-tag="a-tag-of-his-1"]').click()
  for (const name of ['a-tag-of-his-2', 'a-tag-of-his-3']) {
    await button.click()
    await panel.locator(`[data-filter-tag="${name}"]`).click()
  }
  await expect(line).toContainText('Filtered: Note · a-tag-of-his-1 · a-tag-of-his-2 · a-tag-of-his-3')
  await page.mouse.wheel(0, 2_000)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(1_000)
  await inView(720)

  await line.locator('[data-filter-line-clear]').click()
  await expect(line).toHaveCount(0)
  await expect(button).toBeFocused()
  await expect(page.locator('ol > li[data-card-id]')).toHaveCount(13)
})

test('the tag menu: the box has the focus, an empty Enter writes nothing, a search narrows and Enter picks, ticked first, four rows high, a letter on a row lands in the box (UX-13 item 1)', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Tag search', NO_RULES)
  const ids = new Map<string, string>()
  for (const name of ['news', 'هم‌جهت روند', 'خلاف روند', 'London', 'NY open', 'swing']) ids.set(name, await tag(page, accountId, name))
  const note = await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'Searching tags.' })
  const carried = async (): Promise<string[]> =>
    ((await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { tags: Record<string, string[]> }).tags[note.id] ?? []

  await openDayOf(page, accountId, today)
  const row = cardRow(page, 'Searching tags.')
  const menu = page.locator('[data-card-menu-content]')
  const search = menu.locator('[data-menu-search]')
  await row.locator('[data-card-menu]').click()
  await expect(search).toBeFocused()
  // Enter on the empty box: nothing written, the menu still open (data-integrity-reviewer's MAJOR 1 on the plan).
  await page.keyboard.press('Enter')
  await expect(menu).toBeVisible()
  expect(await carried()).toEqual([])
  // Four rows high: the fifth tag is below the list's edge until scrolled.
  const list = menu.locator('[data-menu-list]')
  const edge = await list.boundingBox()
  const fifth = await menu.locator('[data-tag-option="NY open"]').boundingBox()
  if (edge === null || fifth === null) throw new Error('the list and its fifth row have a size')
  expect(edge.height).toBeLessThanOrEqual(4 * 28 + 1)
  expect(fifth.y).toBeGreaterThanOrEqual(edge.y + edge.height - 1)
  // A search narrows by any part of the name, the way he writes it: «همجهت» with no half-space finds «هم‌جهت روند».
  await page.keyboard.type('همجهت')
  await expect(menu.locator('[data-tag-option]')).toHaveCount(1)
  await expect(menu.locator('[data-tag-option="هم‌جهت روند"]')).toHaveAttribute('data-enter', '')
  await page.keyboard.press('Enter')
  await expect(menu).toHaveCount(0)
  await expect.poll(carried).toEqual([ids.get('هم‌جهت روند')])
  await expect(row.locator('[data-card-menu]')).toBeFocused()

  // Open again: the query is gone, the ticked tag is the first row; with the pointer resting on a row, a letter lands in the box.
  await row.locator('[data-card-menu]').click()
  await expect(search).toHaveValue('')
  await expect(menu.locator('[data-tag-option]').first()).toHaveAttribute('data-tag-option', 'هم‌جهت روند')
  await expect(menu.locator('[data-tag-option]').first()).toHaveAttribute('aria-checked', 'true')
  await menu.locator('[data-tag-option="London"]').hover()
  await expect(menu.locator('[data-tag-option="London"]')).toBeFocused()
  await page.keyboard.type('sw')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('sw')
  await expect(menu.locator('[data-tag-option]')).toHaveCount(1)
  // A press on a row picks it and closes the menu: one tag a visit.
  await menu.locator('[data-tag-option="swing"]').click()
  await expect(menu).toHaveCount(0)
  await expect.poll(carried).toEqual([ids.get('هم‌جهت روند'), ids.get('swing')])
  // No match says so; Esc closes the menu, nothing written.
  await row.locator('[data-card-menu]').click()
  await page.keyboard.type('zzz')
  await expect(menu).toContainText('No tag by that name.')
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  expect(await carried()).toEqual([ids.get('هم‌جهت روند'), ids.get('swing')])
})

/**
 * A search narrows the list under a pointer at rest: what stood under it slides away, and the box keeps the focus (BATCH 6's
 * gate of 2026-12-05, the case above red at «a letter on a row lands in the box»). With room below the card the menu opens
 * downward: after «s» «Manage tags…» has slid up under the pointer, after «w» it slides on — and a row the pointer leaves
 * must not take the focus from the box, or his next Enter presses whatever row the focus landed on.
 */
test.describe('with room below the card', () => {
  test.use({ viewport: { width: 1280, height: 1600 } })

  test('the tag menu: a search that slides a row from under the resting pointer leaves the focus in the box', async ({ page }) => {
    const { today } = todayAndYesterday()
    const accountId = await accountByApi(page, 'Tag search, pointer at rest', NO_RULES)
    for (const name of ['news', 'هم‌جهت روند', 'خلاف روند', 'London', 'NY open', 'swing']) await tag(page, accountId, name)
    await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'Rows sliding.' })
    await openDayOf(page, accountId, today)
    const menu = page.locator('[data-card-menu-content]')
    const search = menu.locator('[data-menu-search]')
    const manage = menu.locator('a[role="menuitem"]')
    const hovered = () => manage.evaluate((link) => link.matches(':hover'))
    await cardRow(page, 'Rows sliding.').locator('[data-card-menu]').click()
    await expect(menu).toHaveAttribute('data-side', 'bottom')
    await menu.locator('[data-tag-option="London"]').hover()
    await expect(menu.locator('[data-tag-option="London"]')).toBeFocused()
    await page.keyboard.press('s')
    await expect(menu.locator('[data-tag-option]')).toHaveCount(2)
    await expect.poll(hovered).toBe(true)
    await expect(search).toBeFocused()
    await page.keyboard.press('w')
    await expect(menu.locator('[data-tag-option]')).toHaveCount(1)
    await expect.poll(hovered).toBe(false)
    await expect(search).toBeFocused()
    await expect(search).toHaveValue('sw')
  })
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
