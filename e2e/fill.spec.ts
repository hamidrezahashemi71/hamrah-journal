import { expect, test, type Page, type TestInfo } from '@playwright/test'

import FILL_EN from '../client/features/fill/locale/en.ts'
import { SNAPSHOT } from '../server/test-support/terminal-snapshot.ts'
import { localDay } from '../shared/time.ts'
import type { TerminalReading, TerminalSnapshot } from '../shared/schemas/terminal.ts'
import { openDayOf } from './account-api.ts'
import { pick } from './form-cases.ts'

/**
 * **Filling a `#plan` from MetaTrader** (day 18).
 *
 * The terminal is served through the browser, exactly as `terminal.spec.ts` does it, so the numbers on
 * screen are checked against integers written by hand whatever is running on his desk. The run's own
 * server still points at a connector that is never there (`playwright.config.ts`), so nothing here
 * depends on whether his terminal is open.
 *
 * **Day 16's fixture already exercises both halves and needed no addition:** it holds one `ORDER:` on
 * **XAUUSD** at scale 100 — the seeded instrument, so it fills — and one `POSITION:` on **EURUSD**,
 * which is *not* a row in `instruments`, so it must refuse naming the symbol.
 */

const PINNED_CONNECTOR = 'http://127.0.0.1:9'
const ORDER = SNAPSHOT.orders[0]!
const POSITION = SNAPSHOT.positions[0]!

/**
 * **A MetaTrader login of this test's own**, because one journal account per login is now a rule
 * (D-244, migration 0009) and the e2e journal is shared across a whole run.
 *
 * The first cut gave every test the fixture's own `12345678`, so the second account bound to it was
 * refused — by the rule, correctly. Twelve specs red, and the rule was right: a fixture reusing one
 * login is the same mistake the rule exists to catch, made by a test instead of by a person.
 *
 * **The project is in it too**, and that was a second red worth keeping the reason for: `e2e` and
 * `e2e-rtl` share one `data-e2e` journal, and a per-module counter restarts for each project — so the
 * RTL run asked for logins the English run had already bound, and five specs failed for a reason that
 * had nothing to do with right-to-left. They passed in isolation, which is how cross-project state
 * always looks.
 *
 * Derived from the project, the worker and a counter rather than random, so a failure is reproducible.
 */
const PROJECT_SLOT: Readonly<Record<string, number>> = { e2e: 0, 'e2e-rtl': 1 }

let sequence = 0

const loginFor = (info: TestInfo): number => {
  const slot = PROJECT_SLOT[info.project.name]
  expect(slot, `${info.project.name} needs a slot above, or it will collide with another project`).toBeDefined()
  return 50_000_000 + (slot ?? 0) * 1_000_000 + info.parallelIndex * 10_000 + (sequence += 1)
}

async function serve(page: Page, login: number, snapshot: TerminalSnapshot = SNAPSHOT): Promise<void> {
  const reading: TerminalReading = {
    state: 'present',
    snapshot: { ...snapshot, account: { ...snapshot.account, number: login } },
  }
  await page.route('**/api/terminal', (route) =>
    route.fulfill({ json: { connector_url: PINNED_CONNECTOR, reading } }),
  )
}

/**
 * An account with its MetaTrader binding already set, or not. Its own helper rather than a change to
 * `accountByApi`: the binding is this spec's subject, and no existing spec is edited to add it.
 */
async function accountBoundTo(page: Page, name: string, mt5_account_number: number | null): Promise<string> {
  const response = await page.request.post('/api/accounts', {
    data: {
      name,
      account_type: 'PROP',
      broker: 'FTMO',
      currency: 'USD',
      opened_on: localDay(),
      initial_balance_minor: 1_000_000,
      risk_pct_max_bp: null,
      rr_min_hundredths: null,
      mt5_account_number,
    },
  })
  expect(response.ok(), `the account was created: ${await response.text()}`).toBe(true)
  return ((await response.json()) as { id: string }).id
}

async function openFillPanel(page: Page): Promise<void> {
  await page.getByRole('button', { name: FILL_EN.open }).click()
  await expect(page.getByRole('region', { name: FILL_EN.title })).toBeVisible()
}

const rowOf = (page: Page, ticket: string) => page.locator(`[data-ticket="${ticket}"]`)

test('a bound account fills a plan from a pending order, and the numbers survive a reload', async ({ page }, info) => {
  const login = loginFor(info)
  await serve(page, login)
  const accountId = await accountBoundTo(page, 'Bound', login)
  await openDayOf(page, accountId, localDay())
  await openFillPanel(page)

  await rowOf(page, ORDER.ticket).getByRole('button', { name: FILL_EN.fill }).click()

  // The form opens PRE-FILLED. It has not saved anything yet — MetaTrader supplies the numbers, not the
  // card's existence, so the row appears only when he presses Save (D-024, D-026, D-045).
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Symbol', { exact: true })).toContainText('XAUUSD')
  await expect(dialog.getByLabel('Entry')).toHaveValue('4394.12')
  await expect(dialog.getByLabel('Stop')).toHaveValue('4384.12')
  await expect(dialog.getByLabel('Target')).toHaveValue('4414.12')
  await expect(dialog.getByLabel('Volume (lots)')).toHaveValue('0.20')

  /**
   * **The judgement is empty, and that is correct.** MetaTrader has no opinion about the timeframe or
   * about why he took the trade, and a fill that invented either would be a fabricated record wearing
   * the shape of a real one.
   */
  await expect(dialog.getByLabel('Notes')).toHaveValue('')

  await page.getByRole('dialog').getByRole('button', { name: 'Add Plan' }).click()
  await expect(dialog).toBeHidden()

  await page.reload()
  await page.getByRole('button', { name: 'Unfold all' }).click()

  // Scoped to the card, not the page: the numbers have to be ON THE SAVED ROW, and an unscoped match
  // would also accept the fill panel still showing them. This is the digit-for-digit check in miniature.
  const card = page.locator('ol > li').first()
  await expect(card).toContainText('XAUUSD')
  await expect(card).toContainText('4394.12')
  await expect(card).toContainText('4384.12')
  await expect(card).toContainText('4414.12')
})

test('an instrument the journal does not hold refuses, naming the broker’s own string', async ({ page }, info) => {
  const login = loginFor(info)
  await serve(page, login)
  const accountId = await accountBoundTo(page, 'Bound', login)
  await openDayOf(page, accountId, localDay())
  await openFillPanel(page)

  // EURUSD is in the terminal and not in `instruments`. The refusal names it, because that string is
  // the thing he has to map — never softened to "this symbol".
  const refused = rowOf(page, POSITION.ticket)
  await expect(refused).toContainText('EURUSD')
  await expect(refused.getByRole('button', { name: FILL_EN.fill })).toHaveCount(0)

  // And it is per row: the order beside it is still fillable.
  await expect(rowOf(page, ORDER.ticket).getByRole('button', { name: FILL_EN.fill })).toBeEnabled()
})

test('a terminal logged in to another account refuses, naming both numbers', async ({ page }, info) => {
  const login = loginFor(info)
  const bound = login + 500_000
  await serve(page, login)
  const accountId = await accountBoundTo(page, 'Other broker', bound)
  await openDayOf(page, accountId, localDay())
  await openFillPanel(page)

  const panel = page.getByRole('region', { name: FILL_EN.title })
  // Both numbers, and the way out. A refusal he cannot act on is a dead end with a polite tone.
  await expect(panel).toContainText(String(bound))
  await expect(panel).toContainText(String(login))
  await expect(panel.getByRole('button', { name: FILL_EN.fill })).toHaveCount(0)
})

test('an unbound account is asked once, by name, and never silently bound', async ({ page }, info) => {
  const login = loginFor(info)
  await serve(page, login)
  const accountId = await accountBoundTo(page, 'Unbound', null)
  await openDayOf(page, accountId, localDay())
  await openFillPanel(page)

  const panel = page.getByRole('region', { name: FILL_EN.title })
  await expect(panel).toContainText(String(login))
  await expect(panel).toContainText(SNAPSHOT.account.company)
  // Nothing is fillable until the question is answered.
  await expect(panel.getByRole('button', { name: FILL_EN.fill })).toHaveCount(0)

  await panel.getByRole('button', { name: FILL_EN.bind.confirm }).click()

  // Answered once: the rows are there now, and re-opening does not ask again.
  await expect(rowOf(page, ORDER.ticket).getByRole('button', { name: FILL_EN.fill })).toBeEnabled()
  await page.getByRole('button', { name: FILL_EN.close }).click()
  await openFillPanel(page)
  await expect(panel.getByRole('button', { name: FILL_EN.bind.confirm })).toHaveCount(0)
})

/**
 * **The route the design did not anticipate, found on the day it shipped** (D-256).
 *
 * As it stood on 2026-09-21: `Alpari-MT5-Demo-53080421` was unbound while `Prop-Demo-2` held
 * `53167383`. On 2026-09-18 the terminal was logged in to 53080421, and by the 21st it was logged in
 * to **53167383** — so opening the *unbound* account and pressing the fill offers to bind the account
 * named for one login to the other one. **The terminal changing accounts between the measurement and
 * the check is the real-world route into a wrong binding**, and nothing in D-244's three states sees
 * it: from that account's point of view the binding is simply absent, and ask-once is the correct
 * answer to absent.
 *
 * What stops it is migration 0009's partial unique index, built the same day for a different reason:
 * the login is already held, so the bind is refused and the refusal **names the account holding it**.
 *
 * **That journal state is history, and the hazard is not** (D-262, 2026-10-06). Alpari closed both
 * demos; `Prop-Demo-2` was deleted; `Alpari-MT5-Demo-53080421` is kept history-only and *is* bound to
 * 53080421; he now trades `Alpari_Demo_2_53196379`. He still changes logins between sessions, which is
 * the only premise this test needs — and it needs none of those names, because it builds its own two
 * accounts below.
 */
test('offering to bind a login another account already holds is refused, naming that account', async ({ page }, info) => {
  const login = loginFor(info)
  await serve(page, login)

  // The account that already holds this login — `Prop-Demo-2` when this was written.
  await accountBoundTo(page, `Holder ${String(login)}`, login)

  // The one he happens to have open, which has never been bound.
  const openAccount = await accountBoundTo(page, `Open ${String(login)}`, null)
  await openDayOf(page, openAccount, localDay())
  await openFillPanel(page)

  const panel = page.getByRole('region', { name: FILL_EN.title })

  // The question is asked, because from this account's side the binding is genuinely absent — and it
  // names BOTH sides, so the mismatch is on screen before he presses anything.
  await expect(panel).toContainText(`Open ${String(login)}`)
  await expect(panel).toContainText(String(login))

  await panel.getByRole('button', { name: FILL_EN.bind.confirm }).click()

  // Refused by the index, in the repository's sentence, naming the account that already holds it.
  await expect(panel).toContainText(`is already linked to "Holder ${String(login)}"`)
  // And nothing was filled: the rows never appear.
  await expect(panel.getByRole('button', { name: FILL_EN.fill })).toHaveCount(0)
})

test('filling the same order twice is refused in words, not as a constraint error', async ({ page }, info) => {
  const login = loginFor(info)
  await serve(page, login)
  const accountId = await accountBoundTo(page, 'Bound', login)
  await openDayOf(page, accountId, localDay())

  await openFillPanel(page)
  await rowOf(page, ORDER.ticket).getByRole('button', { name: FILL_EN.fill }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Add Plan' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await openFillPanel(page)
  await rowOf(page, ORDER.ticket).getByRole('button', { name: FILL_EN.fill }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Add Plan' }).click()

  // The dialog stays open with everything still on it (UX rule 4), and says which ticket and which kind.
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText(ORDER.ticket)
  await expect(dialog).toContainText('#plan')
})

/**
 * **The defect this feature would otherwise have shipped with**, and the reason `draftSlot` was widened.
 *
 * `decideDraft` restores unconditionally for any create, in an effect that runs *after* the seed's
 * `useState` initialisers. On the bare `new:PLAN` slot an abandoned hand-written plan would therefore
 * replace every number the terminal supplied — silently, with only "restored" on screen — and he would
 * save a card reporting an entry, a stop and a size he never saw. That is the most expensive thing this
 * app could get wrong, and nothing else in the suite looks at it.
 */
test('a stale hand-written draft cannot overwrite what the terminal supplied', async ({ page }, info) => {
  const login = loginFor(info)
  await serve(page, login)
  const accountId = await accountBoundTo(page, 'Bound', login)
  await openDayOf(page, accountId, localDay())

  // Abandon a hand-written plan: open the picker's #plan, type a different entry, close without saving.
  await page.getByRole('button', { name: '#plan' }).click()
  // He picks gold first: with two instruments the price boxes are inert until he does (D-273, D-305).
  await pick(page, 'Symbol', 'XAUUSD')
  await page.getByRole('dialog').getByLabel('Entry').fill('1234.56')
  await page.getByRole('dialog').getByLabel('Notes').fill('a plan I walked away from')

  /**
   * **Wait for the draft to actually be in storage, and assert it — do not trust the typing.**
   *
   * Drafts are written on a 400 ms debounce whose timer is cleared on unmount, so closing the dialog
   * straight after `fill()` writes nothing at all. The first cut of this test did exactly that: it
   * passed, and it passed just as happily with the fix reverted — a green that proved nothing
   * (ARCHITECTURE.md §7, "a condition checked once at the gate is not an invariant"). The stale draft
   * is this test's precondition, so it is asserted before the part that matters.
   */
  const draftKeys = () =>
    page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('hamrah:card-draft:')))
  await expect.poll(draftKeys, { message: 'the abandoned plan really is in storage' }).toHaveLength(1)
  expect(await draftKeys()).toEqual([expect.stringContaining('new:PLAN')])

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()

  await openFillPanel(page)
  await rowOf(page, ORDER.ticket).getByRole('button', { name: FILL_EN.fill }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Entry'), "the terminal's entry, not the abandoned draft's").toHaveValue('4394.12')
  await expect(dialog.getByLabel('Notes')).toHaveValue('')
})
