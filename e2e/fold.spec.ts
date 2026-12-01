import { expect, test, type Locator, type Page } from '@playwright/test'

import { dialogClosed, openADay, pasteImage, PNG_BASE64, readScreen, toastOf, unfoldAll } from './helpers.ts'
import { accountOnPage, goldPlan, postCard, todayAndYesterday } from './journal-api.ts'
import { kindRow, newCardButton } from './kind-row.ts'

/**
 * **Folding a card to its first line** (14c §1–§6, D-208–D-210).
 *
 * The default is unfolded, which is why every spec before this one passes untouched; this is the spec that reads
 * the folded state. What it holds:
 *
 * - each kind folds to the line that still says what it is, and everything below that line goes;
 * - **the chevron folds and opens nothing, and the header beside it still opens the card** (§4) — to read it, since
 *   READ-1 — the code already did the right thing through `OWN_CLICK_SELECTOR`, and this is what holds it there;
 * - the chevron is a keyboard control with a correct `aria-expanded` and an `aria-controls` that resolves;
 * - Fold all / Unfold all act now; a day always opens folded, with nothing stored (day 17 §5) — unless «فشرده», every
 *   card one row, was the last choice: the one density remembered (UX-11 item 15, D-1064);
 * - the chevron sits at the header's trailing edge in both directions.
 *
 * **Cannot see:** whether the motion *looks* right (the owner's eye); whether a folded card really skips its
 * screenshot request — asserted as the image being absent from the DOM, which is what makes it not load.
 */

const chevron = (scope: Locator): Locator => scope.getByRole('button', { name: /^(Fold|Unfold) card$/ })
const anyDialog = (page: Page): Locator => page.getByRole('dialog')

/** Closed as Radix finishes closing it: `hidden` set and the words gone. Zero height alone is only mid-animation. */
async function expectClosed(panel: Locator): Promise<void> {
  await expect(panel, 'the panel has finished closing').toHaveAttribute('hidden', '')
  await expect(panel).toBeEmpty()
}

/**
 * The panel a chevron controls. Radix keeps the element and empties it once the close animation ends, setting
 * `hidden` — so "folded" is read as this being hidden, not gone. Until then the words are on screen twice (the
 * summary and the closing body), and a strict locator fails at once rather than waiting.
 */
async function panelOf(scope: Locator): Promise<Locator> {
  const id = await chevron(scope).getAttribute('aria-controls')
  expect(id, 'the chevron names its panel').toBeTruthy()
  return scope.page().locator(`[id="${String(id)}"]`)
}

const isRtl = async (page: Page): Promise<boolean> => (await page.locator('html').getAttribute('dir')) === 'rtl'

/** One card of each kind on today's tab, with words that tell their first line from the rest. */
async function aDayOfEveryKind(page: Page): Promise<void> {
  await openADay(page, 'Fold every kind')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()

  await postCard(page, { ...goldPlan(accountId, today, 439_000, 4), body: 'Plan reason\nplan detail' })
  await postCard(page, {
    ...goldPlan(accountId, today, 441_000, 2),
    kind: 'TRADE',
    direction: 'SHORT',
    target_price_scaled: 438_000,
    body: 'Trade words',
  })
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 1234, loss_minor: 0, body: 'Result words' })
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: '\nNote first line\nNote second line' })

  // The analysis through the form, so it carries a real screenshot.
  await newCardButton(page, 'ANALYSIS').click()
  await page.getByRole('dialog').getByLabel('Entry', { exact: true }).fill('Analysis first line\nAnalysis second line')
  await pasteImage(page, PNG_BASE64, 'image/png', 'chart.png')
  await expect(page.locator('form img')).toHaveCount(1)
  await page.getByRole('button', { name: 'Add Analysis' }).click()
  await dialogClosed(page)

  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5; these specs are about what an OPEN card does
  await expect(page.locator('ol > li')).toHaveCount(5)
  await expect(kindRow(page, 'ANALYSIS').locator('img')).toHaveCount(1)
}

async function fold(page: Page, scope: Locator): Promise<void> {
  const panel = await panelOf(scope)
  await chevron(scope).click()
  await expect(chevron(scope)).toHaveAttribute('aria-expanded', 'false')
  await expectClosed(panel)
  await expect(anyDialog(page), 'folding opened something').toHaveCount(0)
}

test('each kind folds to the line that says what it is, and nothing below it', async ({ page }) => {
  await aDayOfEveryKind(page)
  for (const kind of ['PLAN', 'TRADE', 'RESULT', 'NOTE', 'ANALYSIS'] as const) {
    await expect(chevron(kindRow(page, kind)), `${kind} starts unfolded`).toHaveAttribute('aria-expanded', 'true')
  }

  const plan = kindRow(page, 'PLAN')
  await fold(page, plan)
  await expect(plan.getByText('XAUUSD Long · 0.04', { exact: true }), 'the plan keeps its identity line').toBeVisible()
  await expect(plan.getByText('Entry', { exact: true }), 'the prices fold away').toHaveCount(0)
  await expect(plan.getByText('R:R', { exact: true }), 'the R:R folds away').toHaveCount(0)
  await expect(plan.getByText(/Plan reason/), 'the prose folds away').toHaveCount(0)
  await expect(plan.getByRole('button', { name: /^Copy / }), 'the copy icons go with their figures').toHaveCount(0)

  const trade = kindRow(page, 'TRADE')
  await fold(page, trade)
  await expect(trade.getByText('XAUUSD Short · 0.02', { exact: true })).toBeVisible()
  await expect(trade.getByText('Stop', { exact: true })).toHaveCount(0)
  await expect(trade.getByText('Trade words')).toHaveCount(0)

  const result = kindRow(page, 'RESULT')
  await fold(page, result)
  await expect(result.getByText('+12.34', { exact: true }), 'the result keeps its money').toBeVisible()
  await expect(result.getByText('Result words')).toHaveCount(0)

  const note = kindRow(page, 'NOTE')
  await fold(page, note)
  await expect(note.getByText('Note first line', { exact: true }), 'the note keeps its first line').toBeVisible()
  await expect(note.getByText(/Note second line/)).toHaveCount(0)

  const analysis = kindRow(page, 'ANALYSIS')
  await fold(page, analysis)
  await expect(analysis.getByText('Analysis first line', { exact: true })).toBeVisible()
  await expect(analysis.getByText(/Analysis second line/)).toHaveCount(0)
  await expect(analysis.locator('img'), 'a folded card holds no screenshot, so it loads none').toHaveCount(0)

  // One line, clipped rather than wrapped.
  const line = note.getByText('Note first line', { exact: true })
  expect(await line.evaluate((element) => getComputedStyle(element).whiteSpace)).toBe('nowrap')

  // And back: everything that was there is there again, and the summary line is gone.
  await chevron(analysis).click()
  await expect(chevron(analysis)).toHaveAttribute('aria-expanded', 'true')
  await expect(analysis.locator('img')).toHaveCount(1)
  await expect(analysis.getByText(/Analysis second line/)).toBeVisible()
  await chevron(plan).click()
  await expect(plan.getByText('XAUUSD Long · 0.04', { exact: true }), 'the summary shows only while folded').toHaveCount(0)
  await expect(plan.getByText('Entry', { exact: true })).toBeVisible()
})

test('the chevron folds and opens nothing; the header beside it still opens the card', async ({ page }) => {
  await openADay(page, 'Fold surface')
  const { today } = todayAndYesterday()
  await postCard(page, { account_id: accountOnPage(page), kind: 'NOTE', day: today, body: 'Surface words' })
  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5; these specs are about what an OPEN card does
  const note = kindRow(page, 'NOTE')

  await fold(page, note)
  await expect(anyDialog(page), 'the chevron opened the editor').toHaveCount(0)

  await chevron(note).click()
  await expect(chevron(note)).toHaveAttribute('aria-expanded', 'true')
  await expect(anyDialog(page), 'the chevron opened the editor').toHaveCount(0)

  // The gesture he uses most: a click on the header, beside the chevron, opens the card — to read it (READ-1).
  await note.locator('[data-card-chip="NOTE"]').click()
  await expect(readScreen(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await dialogClosed(page)

  // Folded, the header still opens it — and so does the line that stayed.
  await fold(page, note)
  await note.locator('[data-card-chip="NOTE"]').click()
  await expect(readScreen(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await dialogClosed(page)
  await note.getByText('Surface words', { exact: true }).click()
  await expect(readScreen(page)).toBeVisible()
})

test('the copy icons in an unfolded plan still open nothing', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await openADay(page, 'Fold copy')
  const { today } = todayAndYesterday()
  await postCard(page, goldPlan(accountOnPage(page), today, 439_000, 4))
  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5; these specs are about what an OPEN card does

  const plan = kindRow(page, 'PLAN')
  await plan.hover()
  await plan.getByRole('button', { name: 'Copy entry' }).click()
  await expect(toastOf(page, 'copy-figure')).toHaveCount(1)
  await expect(toastOf(page, 'copy-figure')).toBeVisible()
  await expect(toastOf(page, 'copy-figure').locator('[data-toast-text]')).toHaveText('Copied')
  await expect(anyDialog(page), 'a copy icon opened the card').toHaveCount(0)
  await expect(chevron(plan), 'nor did it fold anything').toHaveAttribute('aria-expanded', 'true')
})

test('the chevron is a keyboard control that says what it controls', async ({ page }) => {
  await openADay(page, 'Fold keyboard')
  const { today } = todayAndYesterday()
  await postCard(page, { account_id: accountOnPage(page), kind: 'NOTE', day: today, body: 'Keyboard words' })
  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5; these specs are about what an OPEN card does
  const note = kindRow(page, 'NOTE')

  // Reached by Tab, straight after the card's own actions and its «…» menu (FIELD-1D, D-595: the menu sits before the chevron).
  await note.getByRole('button', { name: 'Delete' }).focus()
  await page.keyboard.press('Tab')
  await expect(note.locator('[data-card-menu]')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(chevron(note)).toBeFocused()
  await expect(chevron(note)).toHaveAccessibleName('Fold card')

  // What it controls exists, and is the text it folds.
  const panel = await panelOf(note)
  await expect(panel).toContainText('Keyboard words')

  await page.keyboard.press('Enter')
  await expect(chevron(note)).toHaveAttribute('aria-expanded', 'false')
  await expectClosed(panel)
  await expect(chevron(note)).toHaveAccessibleName('Unfold card')
  await expect(note.getByText('Keyboard words', { exact: true }), 'the folded line').toBeVisible()
  await expect(anyDialog(page)).toHaveCount(0)

  await page.keyboard.press('Space')
  await expect(chevron(note)).toHaveAttribute('aria-expanded', 'true')
  await expect(panel).toContainText('Keyboard words')
})

test('a day opens folded, and fold all / unfold all act now', async ({ page }) => {
  await openADay(page, 'Fold all', { unfolded: false })
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'First note' })
  await postCard(page, { account_id: accountId, kind: 'ANALYSIS', day: today, body: 'An analysis', timeframe: null })
  await page.reload()
  const chevrons = page.locator('ol > li').getByRole('button', { name: /^(Fold|Unfold) card$/ })
  await expect(chevrons).toHaveCount(2)

  await page.getByRole('button', { name: 'Fold all', exact: true }).click()
  for (const each of await chevrons.all()) await expect(each).toHaveAttribute('aria-expanded', 'false')

  // One press after fold all changes that card and no other.
  await chevron(kindRow(page, 'NOTE')).click()
  await expect(chevron(kindRow(page, 'NOTE'))).toHaveAttribute('aria-expanded', 'true')
  await expect(chevron(kindRow(page, 'ANALYSIS'))).toHaveAttribute('aria-expanded', 'false')

  await page.getByRole('button', { name: 'Unfold all', exact: true }).click()
  for (const each of await chevrons.all()) await expect(each).toHaveAttribute('aria-expanded', 'true')

  // Folded is the default, with nothing to choose and nothing stored (day 17 §5): the checkbox is gone, and so is
  // the key it wrote. Reloading opens folded however the cards were left.
  await expect(page.getByRole('checkbox', { name: 'Start folded' }), 'the preference is gone').toHaveCount(0)

  await page.reload()
  await expect(chevrons).toHaveCount(2)
  for (const each of await chevrons.all()) await expect(each, 'the day opens folded').toHaveAttribute('aria-expanded', 'false')
  await expect(kindRow(page, 'NOTE').getByText('First note', { exact: true }), 'and each still says what it is').toBeVisible()

  // Nothing about folding is stored at all — not one key per card, and no longer one key for the day.
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('hamrah.cards')))
  expect(keys).toEqual([])
})

/**
 * «فشرده» (UX-11 item 15, D-1064): every card one row — its time, its kind and a #result's net, nothing under its
 * header — a card pressed open is whole and a row again when closed, and compact is the one density a reload keeps
 * (`hamrah.dayDensity`, never a `hamrah.cards*` key); fold all takes it away and the day opens folded again.
 */
test('compact draws every card as one row, opens one whole, and is the one density a reload keeps', async ({ page }) => {
  await openADay(page, 'Fold compact', { unfolded: false })
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  await postCard(page, { ...goldPlan(accountId, today, 439_000, 4), timeframe: 'M5', body: 'Plan reason' })
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 12_550, loss_minor: 0, body: 'Closed at target' })
  await page.reload()
  const articles = page.locator('ol > li article')
  await expect(articles).toHaveCount(2)
  const group = page.getByRole('group', { name: 'Card density' })
  const press = (name: string): Locator => group.getByRole('button', { name, exact: true })
  await expect(press('Fold all'), 'a day opens folded').toHaveAttribute('aria-pressed', 'true')

  await press('Compact').click()
  await expect(press('Compact')).toHaveAttribute('aria-pressed', 'true')
  await expect(press('Fold all')).toHaveAttribute('aria-pressed', 'false')
  for (const article of await articles.all()) {
    await expect(article).toHaveAttribute('data-density', 'compact')
    // One row: nothing of the card lies under its header but the row's own padding.
    const below = await article.evaluate((card) => {
      const header = card.querySelector('[data-card-header]')
      if (header === null) return Infinity
      return card.getBoundingClientRect().bottom - header.getBoundingClientRect().bottom - parseFloat(getComputedStyle(card).paddingBlockEnd)
    })
    expect(below, 'the card is one header high').toBeLessThanOrEqual(1)
  }
  const [plan, result] = [kindRow(page, 'PLAN'), kindRow(page, 'RESULT')]
  await expect(plan.getByText('M5', { exact: true }), 'no meta in a row').toHaveCount(0)
  await expect(plan.getByText('Plan reason'), 'no summary in a row').toBeHidden()
  await expect(result.locator('article'), 'a #result carries its one figure').toContainText('125.50')

  // A press opens one card whole; closed again it is a row, never the folded summary.
  await chevron(result).click()
  await expect(result.locator('article')).not.toHaveAttribute('data-density')
  await expect(result.getByText('Closed at target')).toBeVisible()
  await expect(plan.locator('article')).toHaveAttribute('data-density', 'compact')
  await chevron(result).click()
  await expect(result.locator('article')).toHaveAttribute('data-density', 'compact')

  // The one density a reload keeps.
  await page.reload()
  await expect(articles).toHaveCount(2)
  for (const article of await articles.all()) await expect(article, 'the day opens compact').toHaveAttribute('data-density', 'compact')
  expect(await page.evaluate(() => localStorage.getItem('hamrah.dayDensity'))).toBe('compact')

  // Fold all takes it away: folded now and after a reload, as day 17 §5 always had it.
  await press('Fold all').click()
  expect(await page.evaluate(() => localStorage.getItem('hamrah.dayDensity'))).toBeNull()
  await page.reload()
  await expect(articles).toHaveCount(2)
  for (const article of await articles.all()) await expect(article, 'the day opens folded again').not.toHaveAttribute('data-density')
  await expect(chevron(result)).toHaveAttribute('aria-expanded', 'false')
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('hamrah.cards')))
  expect(keys).toEqual([])
})

test('the chevron sits at the header’s trailing edge, in either direction', async ({ page }) => {
  await openADay(page, 'Fold side')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'Side words' })
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 500, loss_minor: 0, body: 'Paid' })
  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5; these specs are about what an OPEN card does
  const rtl = await isRtl(page)

  for (const kind of ['NOTE', 'RESULT'] as const) {
    const scope = kindRow(page, kind)
    const tag = await scope.locator(`[data-card-chip="${kind}"]`).boundingBox()
    const button = await chevron(scope).boundingBox()
    const entry = await scope.locator('article > div').nth(1).boundingBox()
    if (tag === null || button === null || entry === null) throw new Error(`${kind}: not laid out`)

    if (rtl) {
      expect(button.x + button.width, `${kind}: the chevron is left of the kind's name`).toBeLessThanOrEqual(tag.x)
      expect(button.x - entry.x, `${kind}: and at the entry's left edge`).toBeLessThan(24)
    } else {
      expect(button.x, `${kind}: the chevron is right of the kind's name`).toBeGreaterThanOrEqual(tag.x + tag.width)
      expect(entry.x + entry.width - (button.x + button.width), `${kind}: and at the entry's right edge`).toBeLessThan(24)
    }
  }

  // The glyph points the way the line runs while folded.
  const note = kindRow(page, 'NOTE')
  await chevron(note).click()
  await expect(chevron(note)).toHaveText(rtl ? '◂' : '▸')
})

test('with reduced motion, folding takes the words away at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openADay(page, 'Fold still')
  const { today } = todayAndYesterday()
  await postCard(page, { account_id: accountOnPage(page), kind: 'NOTE', day: today, body: 'Still words\nsecond' })
  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5; these specs are about what an OPEN card does
  const note = kindRow(page, 'NOTE')
  const panel = await panelOf(note)
  const bodyNow = (): Promise<number> => note.evaluate((item) => item.querySelectorAll('[data-prose]').length)

  // Read straight after the press, without waiting: one round trip is a few milliseconds, and a 200 ms close would
  // still be holding the words here.
  await chevron(note).click()
  expect(await bodyNow(), 'the words went with the press, not after an animation').toBe(0)
  await expectClosed(panel)

  // Opened again (a card that mounts open is never animated, so this is the first real opening), nothing runs.
  await chevron(note).click()
  await expect(panel).toContainText('Still words')
  expect(await panel.evaluate((element) => getComputedStyle(element).animationName)).toBe('none')
  await chevron(note).click()
  expect(await bodyNow()).toBe(0)
})

/**
 * **A folded plan's three prices** (UX-12 item 10, his rulings (a)–(e); D-1109): on the header's row where it has the room, on their
 * own line right under «XAUUSD …» where it has not — a row of tags, or 390 px — never cut, always E · SL · TP from the left whichever
 * way the page runs; gone when the card opens, and never on a compact row. A plan he let go of says them in the secondary ink.
 * Red-proofs, this file alone: the lead measured as it was squeezed, not whole (the way down red); the fit answering «row» always (the tagged plan red); the glance drawn after the order's and the
 * ending's lines (the withdrawn plan red); `.inactive`'s three tokens taken out (red); the glance drawn on an open card (red).
 */
test('a folded plan says its three prices: on its header’s row, or right under its symbol — never cut, left to right', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openADay(page, 'Folded prices', { unfolded: false })
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const roomy = await postCard(page, { ...goldPlan(accountId, today, 439_000, 4), timeframe: 'M5', body: 'Roomy' })
  const tagged = await postCard(page, { ...goldPlan(accountId, today, 439_000, 4), timeframe: 'M5', body: 'Tagged' })
  const entryOnly = await postCard(page, { account_id: accountId, kind: 'PLAN', day: today, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 440_000, body: 'One price' })
  await postCard(page, { ...goldPlan(accountId, today, 439_000, 4), kind: 'TRADE', body: 'A trade' })
  const tags = await Promise.all(['a-long-enough-tag', 'and-another-tag', 'and-a-third-one'].map(async (name) => {
    const response = await page.request.post(`/api/accounts/${accountId}/tags`, { data: { name, colour: 'jade', emoji: null } })
    expect(response.status(), await response.text()).toBe(201)
    return ((await response.json()) as { id: string }).id
  }))
  expect((await page.request.put(`/api/cards/${tagged.id}/tags`, { data: { tag_ids: tags } })).ok()).toBe(true)
  expect((await page.request.post(`/api/cards/${tagged.id}/withdrawal`)).status()).toBe(201)
  await page.reload()

  const card = (id: string): Locator => page.locator(`[data-card-id="${id}"]`)
  const prices = (id: string): Locator => card(id).locator('[data-plan-prices]')
  const box = async (locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> => {
    const found = await locator.boundingBox()
    if (found === null) throw new Error('not drawn')
    return found
  }
  /** Left to right, one after the other; no pair cut, none outside its card. */
  const readsLeftToRight = async (id: string): Promise<void> => {
    const pairs = prices(id).locator('[data-price]')
    await expect(pairs).toHaveText(['E 4400.00', 'SL 4390.00', 'TP 4404.00'])
    const row = await box(card(id))
    const boxes = await Promise.all((await pairs.all()).map(box))
    for (const [index, one] of boxes.entries()) {
      const before = boxes[index - 1]
      if (before !== undefined && Math.abs(before.y - one.y) < 2) expect(one.x, 'one after the other').toBeGreaterThan(before.x + before.width)
      else if (before !== undefined) expect(one.y, 'or on the next line').toBeGreaterThan(before.y)
      expect(one.x).toBeGreaterThanOrEqual(row.x)
      expect(one.x + one.width).toBeLessThanOrEqual(row.x + row.width)
    }
    for (const pair of await pairs.all()) expect(await pair.evaluate((element) => element.scrollWidth <= Math.ceil(element.getBoundingClientRect().width)), 'no pair is cut').toBe(true)
    expect(await prices(id).evaluate((element) => element.scrollWidth <= element.clientWidth + 1), 'the line is not cut').toBe(true)
  }

  // At 1280: the plan with no tag has the room — its prices stand in the header, between its kind and its controls.
  await readsLeftToRight(roomy.id)
  await expect(card(roomy.id).locator('[data-card-glance]')).toHaveAttribute('data-card-glance', 'row')
  const [header, onRow, chip] = await Promise.all([box(card(roomy.id).locator('[data-card-header]')), box(prices(roomy.id)), box(card(roomy.id).locator('[data-card-chip]'))])
  expect(onRow.y).toBeGreaterThanOrEqual(header.y - 1)
  expect(onRow.y + onRow.height).toBeLessThanOrEqual(header.y + header.height + 1)
  if (await isRtl(page)) expect(onRow.x + onRow.width, 'after the kind, right to left').toBeLessThanOrEqual(chip.x)
  else expect(onRow.x, 'after the kind').toBeGreaterThanOrEqual(chip.x + chip.width)
  // Its header is no taller for them than one without: UX rule 9.
  expect(header.height).toBeLessThanOrEqual(27)

  // A row of tags leaves none: the line is right under the symbol's, above what became of the plan — and, let go of, in grey.
  await readsLeftToRight(tagged.id)
  await expect(card(tagged.id).locator('[data-card-glance]')).toHaveAttribute('data-card-glance', 'under')
  const identity = card(tagged.id).getByText('XAUUSD Long · 0.04', { exact: true })
  const [line, under, ending] = await Promise.all([box(identity), box(prices(tagged.id)), box(card(tagged.id).locator('[data-plan-closure]'))])
  expect(under.y, 'under the symbol’s line').toBeGreaterThanOrEqual(line.y + line.height - 1)
  expect(under.y + under.height, 'above its ending').toBeLessThanOrEqual(ending.y + 1)
  const inks = (id: string): Promise<string[]> => prices(id).locator('[data-price] > :last-child').evaluateAll((figures) => figures.map((figure) => getComputedStyle(figure).color))
  expect(new Set(await inks(roomy.id)).size, 'three inks').toBe(3)
  expect(new Set(await inks(tagged.id)), 'a plan he let go of: the secondary ink alone').toEqual(new Set([await identity.evaluate((element) => getComputedStyle(element).color)]))

  // A price the plan lacks is left out; a #trade's folded line is as it was.
  await expect(prices(entryOnly.id).locator('[data-price]')).toHaveText(['E 4400.00'])
  await expect(kindRow(page, 'TRADE').locator('[data-plan-prices]')).toHaveCount(0)

  // At 390 every plan's line is under its symbol's, wrapping between pairs.
  await page.setViewportSize({ width: 390, height: 800 })
  await expect(card(roomy.id).locator('[data-card-glance]')).toHaveAttribute('data-card-glance', 'under')
  await readsLeftToRight(roomy.id)
  const [symbol, narrow] = await Promise.all([box(card(roomy.id).getByText('XAUUSD Long · 0.04', { exact: true })), box(prices(roomy.id))])
  expect(narrow.y).toBeGreaterThanOrEqual(symbol.y + symbol.height - 1)
  // And back: the room decides, not what it decided last.
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(card(roomy.id).locator('[data-card-glance]')).toHaveAttribute('data-card-glance', 'row')

  // On the way down, step by step: while they stand on the row, nothing before them on it is cut for them.
  const seen = new Set<string | null>()
  for (let width = 660; width >= 390; width -= 15) {
    await page.setViewportSize({ width, height: 800 })
    await page.evaluate(() => new Promise((settled) => { requestAnimationFrame(() => { requestAnimationFrame(settled) }) }))
    const place = await card(roomy.id).locator('[data-card-glance]').getAttribute('data-card-glance')
    seen.add(place)
    const cut = await card(roomy.id).locator('[data-card-header] > :first-child > *').evaluateAll((parts) => parts.filter((part) => part.scrollWidth > Math.ceil(part.getBoundingClientRect().width)).length)
    if (place === 'row') expect(cut, `nothing cut at ${String(width)} px`).toBe(0)
  }
  expect(seen).toEqual(new Set(['row', 'under']))
  await page.setViewportSize({ width: 1280, height: 800 })

  // Open: the body says them, and the glance is gone. Compact: one row, as it was.
  await chevron(card(roomy.id)).click()
  await expect(prices(roomy.id)).toHaveCount(0)
  await page.getByRole('button', { name: 'Compact', exact: true }).click()
  await expect(page.locator('article[data-density="compact"]')).toHaveCount(4)
  await expect(page.locator('[data-plan-prices]')).toHaveCount(0)
})
