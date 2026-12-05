import { expect, test, type Locator, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { localDay } from '../shared/time.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { apply } from './form-cases.ts'
import { blur, dialogClosed, openAccountForm, pressAPlayIfAsked, unfoldAll } from './helpers.ts'
import { kindRow, newCardButton } from './kind-row.ts'

/**
 * **Numbers read the way MetaTrader prints them, whichever way the page runs** — PHASE3 spec §3 and §4.
 *
 * 12a's flip walk found the layout mirrored and the figures scrambled (D-150): `USD10,125.50`,
 * `USD · 1.00% 100.00`, `Sep 13:32 15`, `125.50+`, `plan#`. In a right-to-left paragraph the Unicode bidi
 * algorithm moves a Latin run and its neutral punctuation — a sign, a `#`, a `·` — to wherever the paragraph
 * puts them. Beside a terminal printing `4400.00`, a reordered figure is a misread trade.
 *
 * Runs in **both** projects: in `e2e` it holds that nothing regresses left-to-right; in `e2e-rtl` it is the
 * test (D-153). It asserts what is on screen, not an attribute alone: a figure reads left to right when its
 * first character is laid out left of its last, measured through a DOM `Range` over its own text.
 *
 * **Cannot see:** whether a Farsi *sentence* around a figure reads well — that is 12b-2's copy and the
 * owner's eye; and the arrow glyphs, which point but do not read (spec §6, 12c).
 */

/** Where a figure's first and last visible characters are laid out, left edge in CSS pixels. */
async function edges(target: Locator): Promise<{ first: number; last: number; text: string }> {
  return target.evaluate((element) => {
    const nodes: Text[] = []
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node instanceof Text && node.data.trim() !== '') nodes.push(node)
    }
    const [firstNode] = nodes
    const lastNode = nodes.at(-1)
    if (firstNode === undefined || lastNode === undefined) throw new Error('no text to measure')

    const xOf = (node: Text, index: number): number => {
      const range = document.createRange()
      range.setStart(node, index)
      range.setEnd(node, index + 1)
      return range.getBoundingClientRect().x
    }
    return {
      first: xOf(firstNode, firstNode.data.search(/\S/)),
      last: xOf(lastNode, lastNode.data.trimEnd().length - 1),
      text: (element.textContent ?? '').trim(),
    }
  })
}

/**
 * Soft, as is every check below: each figure and each box is its own finding, and one run should name them
 * all rather than stop at the first — a report of "the balance" that hides "and the risk figure" is half one.
 */
async function readsLeftToRight(target: Locator): Promise<void> {
  await expect(target).toBeVisible()
  const { first, last, text } = await edges(target)
  expect.soft(first, `"${text}" reads left to right: its first character is left of its last`).toBeLessThan(last)
}

/** A box a number, a date or a time is typed into: left-to-right by attribute, and laid out that way. */
async function isLeftToRightBox(box: Locator, label: string): Promise<void> {
  await expect.soft(box, `${label} carries dir="ltr"`).toHaveAttribute('dir', 'ltr', { timeout: 1_000 })
  expect.soft(await box.evaluate((element) => element.matches(':dir(ltr)')), `${label} lays out left to right`).toBe(true)
}

/** `openADay`'s steps from an open account form, split so the boxes spec can look at the form first. */
async function createAccount(page: Page, name: string): Promise<void> {
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Broker').fill('FTMO')
  await page.getByLabel('Starting balance').fill('10000.00')
  await page.getByRole('button', { name: /^Create/ }).click()
  await expect(newCardButton(page, 'ANALYSIS')).toBeEnabled()
}

test('every box that holds a number, a date or a time is left-to-right, and -4400.00 types as written', async ({ page }) => {
  await openAccountForm(page)
  for (const label of ['Opened on', 'Starting balance', 'Max risk per trade (%)', 'Minimum R:R']) {
    await isLeftToRightBox(page.getByLabel(label, { exact: true }), label)
  }
  await createAccount(page, 'Bidi boxes')
  const dialog = page.getByRole('dialog')
  const box = (label: string) => dialog.getByLabel(label, { exact: true })

  await newCardButton(page, 'PLAN').click()
  for (const label of ['Day', 'Time', 'Entry', 'Stop', 'Target', 'Risk %', 'Risk amount', 'Volume (lots)']) {
    await isLeftToRightBox(box(label), label)
  }
  // A leading sign is where an RTL box goes wrong first. Typed a key at a time, as a person does.
  // He picks gold: with two instruments the journal no longer picks one for him (D-273, D-305).
  await apply(page, { label: 'Symbol', select: 'XAUUSD' })
  await box('Entry').pressSequentially('-4400.00')
  await expect(box('Entry')).toHaveValue('-4400.00')
  await isLeftToRightBox(box('Entry'), 'Entry holding -4400.00')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)

  await newCardButton(page, 'RESULT').click()
  for (const label of ['Profit', 'Loss']) await isLeftToRightBox(box(label), label)
  await page.keyboard.press('Escape')
  await dialogClosed(page)

  await blur(page)
  await page.keyboard.press('c')
  await expect(dialog.getByRole('heading', { name: 'Position size' })).toBeVisible()
  for (const label of ['Account size', 'Entry', 'Stop', 'Risk %', 'Risk amount', 'Volume (lots)']) {
    await isLeftToRightBox(box(label), label)
  }
})

test('every figure reads in the order it is written — money, risk, a sign, a hashtag', async ({ page }) => {
  await openAccountForm(page)
  await createAccount(page, 'Bidi figures')
  const dialog = page.getByRole('dialog')

  // His kind of line: Farsi words, a symbol and two prices in one sentence.
  const sentence = 'فروش XAUUSD در 4400.00 با حد ضرر 4410.00'
  await newCardButton(page, 'PLAN').click()
  await apply(page, { label: 'Notes', fill: sentence })
  // He picks gold: with two instruments the journal no longer picks one for him (D-273, D-305).
  await apply(page, { label: 'Symbol', select: 'XAUUSD' })
  await apply(page, { label: 'Entry', fill: '4400.00' })
  await apply(page, { label: 'Stop', fill: '4399.00' })
  await apply(page, { label: 'Time', fill: '1332' })
  // 1.00% of 10,000.00 over a 1.00 stop on gold: 1.00 lot, which risks 100.00.
  await readsLeftToRight(dialog.getByText('100.00 USD · 1.00%'))
  await pressAPlayIfAsked(page) // PLAY-1A (D-992): a #plan saves with a play pressed
  await dialog.getByRole('button', { name: 'Add Plan' }).click()
  await dialogClosed(page)

  // «پلن‌های باز» and its `15 Sep 13:32` date left in UX-6A item 3 (D-811).
  await unfoldAll(page) // a day opens folded since day 17 §5: this spec reads the sentence inside the card
  const planRow = kindRow(page, 'PLAN')
  // The kind's name (UX-11 item 5): `dir="auto"`, so its Latin reads left to right in a right-to-left page.
  await readsLeftToRight(planRow.locator('[data-card-chip="PLAN"] bdi'))

  // The sentence is Farsi, so its paragraph runs right to left: each part sits left of the one before it,
  // and each figure inside it still reads left to right on its own.
  const prose = planRow.locator('[data-prose]')
  await expect(prose).toHaveText(sentence)
  const parts = ['فروش', 'XAUUSD', 'در', '4400.00', 'با', 'حد ضرر', '4410.00']
  const centres = await prose.evaluate((element, words) => {
    const node = element.firstChild
    if (!(node instanceof Text)) throw new Error('the body is not a single text node')
    let from = 0
    return words.map((word) => {
      const start = node.data.indexOf(word, from)
      from = start + word.length
      const range = document.createRange()
      range.setStart(node, start)
      range.setEnd(node, start + word.length)
      const rect = range.getBoundingClientRect()
      return rect.x + rect.width / 2
    })
  }, parts)
  for (let index = 1; index < parts.length; index += 1) {
    expect(centres[index], `"${String(parts[index])}" sits left of "${String(parts[index - 1])}"`).toBeLessThan(
      centres[index - 1] ?? Number.NaN,
    )
  }

  await newCardButton(page, 'RESULT').click()
  await apply(page, { label: 'Profit', fill: '125.50' })
  await apply(page, { label: 'Time', fill: '1400' })
  await dialog.getByRole('button', { name: 'Add Result' }).click()
  await dialogClosed(page)

  await readsLeftToRight(kindRow(page, 'RESULT').getByText(/^\+125\.50/))
  // The header's balance, with its symbol in front since HEADER-1 (D-558): `$10,125.50` must still read left to right.
  const balances = page.getByText('$10,125.50', { exact: true })
  await expect(balances.first()).toBeVisible()
  for (const balance of await balances.all()) await readsLeftToRight(balance)
})

/** Where each of `parts` is laid out inside `target`, left edge in CSS pixels — found in its text nodes. */
async function partEdges(target: Locator, parts: readonly string[]): Promise<number[]> {
  return target.evaluate((element, wanted) => {
    const nodes: Text[] = []
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) if (node instanceof Text) nodes.push(node)
    return wanted.map((part) => {
      const node = nodes.find((candidate) => candidate.data.includes(part))
      if (node === undefined) throw new Error(`"${part}" is not in the text`)
      const range = document.createRange()
      range.setStart(node, node.data.indexOf(part))
      range.setEnd(node, node.data.indexOf(part) + part.length)
      return range.getBoundingClientRect().x
    })
  }, parts)
}

/**
 * **A figure inside a Farsi sentence reads in order** — 12b-3, closing D-165's "cannot see": the cases above run
 * English. In Farsi, a sentence runs right to left around its figures, so this measures both at once on the one
 * sentence that holds a Latin date, a Farsi word and a clock time: the backup line, `15 Sep ساعت 13:32`.
 *
 * Unisolated, `12 Sep` is two runs in a right-to-left paragraph and lays out as `Sep 12`. And the day, said first,
 * sits right of the clock.
 *
 * **The backup state is served, not taken.** The first cut pressed "Back up now", which copies the whole e2e
 * journal — hundreds of accounts and screenshots by then — and the specs after it met a server still busy with it
 * (12b-3's first verify run). This asks how a sentence is laid out, so the panel is given a backup from
 * `12 Sep 14:30` and nothing is written; taking and restoring backups are the integration suite's.
 */
test.describe('in Farsi', () => {
  test.use({
    storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] },
  })

  test('the backup line keeps its date and clock in order inside a Farsi sentence', async ({ page }) => {
    const counts = { accounts: 2, cards: 40, images: 12 }
    await page.route('**/api/backups', async (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      return route.fulfill({
        json: { backup: { name: 'backup-served', created_at: '2026-09-12T14:30:00+03:30', ...counts }, journal: counts },
      })
    })
    await page.goto('/#/backups')

    const status = page.getByText(/^آخرین پشتیبان: /)
    await expect(status).toHaveText('آخرین پشتیبان: 12 Sep ساعت 14:30 — 2 حساب، 40 کارت، 12 اسکرین‌شات.')

    const [dayX, monthX, clockX] = await partEdges(status, ['12', 'Sep', '14:30'])
    expect.soft(dayX, '"12 Sep" reads left to right: the day number is left of the month').toBeLessThan(monthX ?? Number.NaN)
    expect.soft(clockX, 'the sentence runs right to left: the clock, said last, is left of the day').toBeLessThan(dayX ?? Number.NaN)
  })

  /**
   * **«سلامت لبه 60 روز» keeps each figure whole** (GUARD-BOX-1 C1, D-1139; his screenshot of 2026-11-23): one plain string
   * drew «-20 · 4.01R روز ترند · افت %9.78» — the minus beside the day count, the % on the wrong side. His week's run is
   * served (−401 hundredths of R, 20 trend days, 978 bp), nothing written.
   */
  test('the edge-health line keeps every figure whole — −4.01R with its minus, 20, 9.78% with its sign on its side', async ({ page }) => {
    const accountId = await accountByApi(page, `Edge line bidi ${test.info().project.name}`, { risk_pct_max_bp: null, rr_min_hundredths: null })
    await page.route('**/api/edge-health/accounts/*', async (route) => route.fulfill({
      json: {
        currency: 'USD', week: null,
        health: { period_from: '2026-09-23', period_to: '2026-11-21', days: 60, trend_days: 20, trades: 31, sum_r_hundredths: -401, net_minor: -40_100, max_dd_bp: 978, max_dd_minor: 97_800, few_trend_days: false },
      },
    }))
    await openDayOf(page, accountId, localDay())

    const figures = page.locator('[data-edge-line="health"] [data-edge-figure]')
    await expect(figures).toHaveText(['−4.01R', '20', '9.78%'])
    for (const figure of await figures.all()) await readsLeftToRight(figure)
    const [minusX, fourX] = await partEdges(figures.first(), ['−', '4'])
    expect.soft(minusX, '−4.01R keeps its minus: left of its 4').toBeLessThan(fourX ?? Number.NaN)
    const [nineX, percentX] = await partEdges(figures.nth(2), ['9', '%'])
    expect.soft(nineX, '9.78% keeps its sign on its side: right of the 9').toBeLessThan(percentX ?? Number.NaN)
  })

  /**
   * **«آمار»'s Farsi sentences keep each figure whole** (BIDI-1, D-1157; GUARD-BOX-1_PLAN §1.4 row 10): «نرخ برد 45.00%»
   * drew its % left of the 45, and the expectancy's «بازهٔ اطمینان 95%: −0.18R …» its minus beside the wrong side. The
   * report is the server's for a new account, its outcomes and expectancy served — a journal cannot close a trade without
   * the sync — and nothing written.
   */
  test('«آمار» keeps 45.00% with its sign on its side, and the interval’s 95% and −0.18R whole', async ({ page }) => {
    const accountId = await accountByApi(page, `Stats bidi ${test.info().project.name}`, { risk_pct_max_bp: null, rr_min_hundredths: null })
    await page.route('**/api/stats/accounts/**', async (route) => {
      const response = await route.fetch()
      const report = (await response.json()) as { execution: Record<string, unknown> } & Record<string, unknown>
      await route.fulfill({
        response,
        json: {
          ...report,
          execution: { ...report.execution, trades_n: 20 },
          win_rate: { n: 20, wins_n: 9, bp: 4500 },
          outcomes: { n: 20, parts: [{ part: 'win', n: 9, share_bp: 4500 }, { part: 'loss', n: 8, share_bp: 4000 }, { part: 'breakeven', n: 1, share_bp: 500 }, { part: 'early_exit', n: 1, share_bp: 500 }, { part: 'outside_plan', n: 1, share_bp: 500 }] },
          expectancy: { net_minor: 98, r_hundredths: 23, r_n: 12, n: 12, r_unknown_n: 0, r_low_hundredths: -18, r_high_hundredths: 64 },
        },
      })
    })
    await page.goto(`/#/stats?account=${accountId}`)

    const rate = page.locator('[data-cell="outcome-win-rate"]')
    await expect(rate).toHaveText('نرخ برد 45.00% (9 از 20)')
    const [fourX, percentX] = await partEdges(rate, ['45', '%'])
    expect.soft(fourX, '45.00% keeps its sign on its side: right of the 45').toBeLessThan(percentX ?? Number.NaN)

    const interval = page.locator('[data-cell="expectancy"] [data-expectancy] span').filter({ hasText: /^بازهٔ اطمینان/ })
    await expect(interval).toHaveText('بازهٔ اطمینان 95%: −0.18R تا +0.64R')
    const [ninetyX, signX] = await partEdges(interval, ['95', '%'])
    expect.soft(ninetyX, '95% keeps its sign on its side: right of the 95').toBeLessThan(signX ?? Number.NaN)
    const [minusX, zeroX] = await partEdges(interval, ['−', '0.18'])
    expect.soft(minusX, '−0.18R keeps its minus: left of its 0.18').toBeLessThan(zeroX ?? Number.NaN)
  })
})
