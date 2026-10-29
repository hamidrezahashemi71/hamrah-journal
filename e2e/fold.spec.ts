import { expect, test, type Locator, type Page } from '@playwright/test'

import { dialogClosed, openADay, pasteImage, PNG_BASE64, toastOf, unfoldAll } from './helpers.ts'
import { accountOnPage, goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **Folding a card to its first line** (14c §1–§6, D-208–D-210).
 *
 * The default is unfolded, which is why every spec before this one passes untouched; this is the spec that reads
 * the folded state. What it holds:
 *
 * - each kind folds to the line that still says what it is, and everything below that line goes;
 * - **the chevron folds and opens nothing, and the header beside it still opens the card** (§4) — the code already
 *   did the right thing through `OWN_CLICK_SELECTOR`, and this is what holds it there;
 * - the chevron is a keyboard control with a correct `aria-expanded` and an `aria-controls` that resolves;
 * - Fold all / Unfold all act now; a day always opens folded, with nothing stored (day 17 §5);
 * - the chevron sits at the header's trailing edge in both directions.
 *
 * **Cannot see:** whether the motion *looks* right (the owner's eye); whether a folded card really skips its
 * screenshot request — asserted as the image being absent from the DOM, which is what makes it not load.
 */

const row = (page: Page, hashtag: string): Locator => page.locator('ol > li').filter({ hasText: hashtag })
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
  await page.getByRole('button', { name: '#analysis' }).click()
  await page.getByRole('dialog').getByLabel('Entry', { exact: true }).fill('Analysis first line\nAnalysis second line')
  await pasteImage(page, PNG_BASE64, 'image/png', 'chart.png')
  await expect(page.locator('form img')).toHaveCount(1)
  await page.getByRole('button', { name: 'Add Analysis' }).click()
  await dialogClosed(page)

  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5; these specs are about what an OPEN card does
  await expect(page.locator('ol > li')).toHaveCount(5)
  await expect(row(page, '#analysis').locator('img')).toHaveCount(1)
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
  for (const hashtag of ['#plan', '#trade', '#result', '#note', '#analysis']) {
    await expect(chevron(row(page, hashtag)), `${hashtag} starts unfolded`).toHaveAttribute('aria-expanded', 'true')
  }

  const plan = row(page, '#plan')
  await fold(page, plan)
  await expect(plan.getByText('XAUUSD Long · 0.04', { exact: true }), 'the plan keeps its identity line').toBeVisible()
  await expect(plan.getByText('Entry', { exact: true }), 'the prices fold away').toHaveCount(0)
  await expect(plan.getByText('R:R', { exact: true }), 'the R:R folds away').toHaveCount(0)
  await expect(plan.getByText(/Plan reason/), 'the prose folds away').toHaveCount(0)
  await expect(plan.getByRole('button', { name: /^Copy / }), 'the copy icons go with their figures').toHaveCount(0)

  const trade = row(page, '#trade')
  await fold(page, trade)
  await expect(trade.getByText('XAUUSD Short · 0.02', { exact: true })).toBeVisible()
  await expect(trade.getByText('Stop', { exact: true })).toHaveCount(0)
  await expect(trade.getByText('Trade words')).toHaveCount(0)

  const result = row(page, '#result')
  await fold(page, result)
  await expect(result.getByText('+12.34', { exact: true }), 'the result keeps its money').toBeVisible()
  await expect(result.getByText('Result words')).toHaveCount(0)

  const note = row(page, '#note')
  await fold(page, note)
  await expect(note.getByText('Note first line', { exact: true }), 'the note keeps its first line').toBeVisible()
  await expect(note.getByText(/Note second line/)).toHaveCount(0)

  const analysis = row(page, '#analysis')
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
  const note = row(page, '#note')

  await fold(page, note)
  await expect(anyDialog(page), 'the chevron opened the editor').toHaveCount(0)

  await chevron(note).click()
  await expect(chevron(note)).toHaveAttribute('aria-expanded', 'true')
  await expect(anyDialog(page), 'the chevron opened the editor').toHaveCount(0)

  // The gesture he uses most: a click on the header, beside the chevron, opens the card.
  await note.getByText('#note', { exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Edit note' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)

  // Folded, the header still opens it — and so does the line that stayed.
  await fold(page, note)
  await note.getByText('#note', { exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Edit note' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)
  await note.getByText('Surface words', { exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Edit note' })).toBeVisible()
})

test('the copy icons in an unfolded plan still open nothing', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await openADay(page, 'Fold copy')
  const { today } = todayAndYesterday()
  await postCard(page, goldPlan(accountOnPage(page), today, 439_000, 4))
  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5; these specs are about what an OPEN card does

  const plan = row(page, '#plan')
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
  const note = row(page, '#note')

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
  await chevron(row(page, '#note')).click()
  await expect(chevron(row(page, '#note'))).toHaveAttribute('aria-expanded', 'true')
  await expect(chevron(row(page, '#analysis'))).toHaveAttribute('aria-expanded', 'false')

  await page.getByRole('button', { name: 'Unfold all', exact: true }).click()
  for (const each of await chevrons.all()) await expect(each).toHaveAttribute('aria-expanded', 'true')

  // Folded is the default, with nothing to choose and nothing stored (day 17 §5): the checkbox is gone, and so is
  // the key it wrote. Reloading opens folded however the cards were left.
  await expect(page.getByRole('checkbox', { name: 'Start folded' }), 'the preference is gone').toHaveCount(0)

  await page.reload()
  await expect(chevrons).toHaveCount(2)
  for (const each of await chevrons.all()) await expect(each, 'the day opens folded').toHaveAttribute('aria-expanded', 'false')
  await expect(row(page, '#note').getByText('First note', { exact: true }), 'and each still says what it is').toBeVisible()

  // Nothing about folding is stored at all — not one key per card, and no longer one key for the day.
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

  for (const hashtag of ['#note', '#result']) {
    const scope = row(page, hashtag)
    const tag = await scope.getByText(hashtag, { exact: true }).boundingBox()
    const button = await chevron(scope).boundingBox()
    const entry = await scope.locator('article > div').nth(1).boundingBox()
    if (tag === null || button === null || entry === null) throw new Error(`${hashtag}: not laid out`)

    if (rtl) {
      expect(button.x + button.width, `${hashtag}: the chevron is left of the hashtag`).toBeLessThanOrEqual(tag.x)
      expect(button.x - entry.x, `${hashtag}: and at the entry's left edge`).toBeLessThan(24)
    } else {
      expect(button.x, `${hashtag}: the chevron is right of the hashtag`).toBeGreaterThanOrEqual(tag.x + tag.width)
      expect(entry.x + entry.width - (button.x + button.width), `${hashtag}: and at the entry's right edge`).toBeLessThan(24)
    }
  }

  // The glyph points the way the line runs while folded.
  const note = row(page, '#note')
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
  const note = row(page, '#note')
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
