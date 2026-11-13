import { expect, test, type Page } from '@playwright/test'

import { accountByApi, openDayOf } from './account-api.ts'
import { pick } from './form-cases.ts'
import { dialogClosed, openADay, pressAPlayIfAsked, pressCardAction, unfoldAll } from './helpers.ts'
import { goldPlan, openPlansOf, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **The whole of 11c″'s "done means", pressed through the browser.**
 *
 * He writes a `#plan` before the open, sees it open on its card, presses one button when he
 * takes the trade, corrects the new `#trade` to what actually filled — and the plan still says what he
 * intended. `PHASE2_PLAN_CARD_SPEC.md` Part 2 §9: the button creates, it never converts.
 *
 * Every assertion reads the screen or the API, never what the spec itself typed back to itself: the
 * plan's volume is *computed* by the form (Part 5), so it is read off the dialog before saving and
 * compared with what the plan reopens with and what the trade was seeded with.
 */

const dialog = (page: Page) => page.getByRole('dialog')
const box = (page: Page, label: string) => dialog(page).getByLabel(label, { exact: true })

async function fill(page: Page, label: string, value: string): Promise<void> {
  await box(page, label).fill(value)
  await box(page, label).press('Tab')
}

/** Reopen the day's card of this hashtag, hand the check its dialog, and close it untouched. */
async function reopen(page: Page, hashtag: string, check: () => Promise<void>): Promise<void> {
  await page.locator('ol > li').filter({ hasText: hashtag }).getByRole('button', { name: 'Edit' }).click()
  await expect(dialog(page)).toBeVisible()
  await check()
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)
}

test('a plan, recorded as the trade that filled, keeps what it intended', async ({ page }) => {
  await openADay(page, 'Plan to trade')
  expect(await openPlansOf(page)).toHaveLength(0)

  // --- The plan, before the open. Three prices and a percentage; the app supplies the size.
  await page.getByRole('button', { name: '#plan' }).click()
  await fill(page, 'Notes', 'فروش در مقاومت لندن')
  // Direction is a Radix control from 13b-2 and Timeframe is still native; `pick` covers both (D-182).
  await pick(page, 'Direction', 'SHORT')
  await pick(page, 'Timeframe', 'M15')
  // He picks gold: with two instruments the journal no longer picks one for him (D-273, D-305).
  await pick(page, 'Symbol', 'XAUUSD')
  await fill(page, 'Entry', '4394.12')
  await fill(page, 'Stop', '4399.12')
  await fill(page, 'Target', '4380.00')
  const plannedVolume = await box(page, 'Volume (lots)').inputValue()
  expect(plannedVolume, 'the form sized the plan').not.toBe('')
  await pressAPlayIfAsked(page) // PLAY-1A (D-992): a #plan saves with a play pressed
  await dialog(page).getByRole('button', { name: 'Add Plan' }).click()
  await dialogClosed(page)

  // --- It is working: the server holds it open, and its card says what it is. (The strip that listed it on every day
  // left in UX-6A item 3, D-811.)
  expect((await openPlansOf(page)).map((plan) => plan.body)).toEqual(['فروش در مقاومت لندن'])
  const row = page.locator('ol > li').filter({ hasText: '#plan' })
  await expect(row).toContainText('XAUUSD Short')

  // --- He takes it. One press, from the plan's card.
  await pressCardAction(page, row, 'Record the trade')
  await expect(dialog(page).getByRole('heading', { name: 'Record the trade' })).toBeVisible()

  // Seeded with the plan's numbers — a starting point, not a copy of its words.
  // The two Radix boxes carry their value as `data-value`; Timeframe is still a native select (13b-2).
  await expect(box(page, 'Symbol')).toHaveAttribute('data-value', 'XAUUSD')
  await expect(box(page, 'Direction')).toHaveAttribute('data-value', 'SHORT')
  await expect(box(page, 'Timeframe')).toHaveValue('M15')
  await expect(box(page, 'Entry')).toHaveValue('4394.12')
  await expect(box(page, 'Stop')).toHaveValue('4399.12')
  await expect(box(page, 'Target')).toHaveValue('4380.00')
  await expect(box(page, 'Volume (lots)')).toHaveValue(plannedVolume)
  await expect(box(page, 'Notes')).toHaveValue('')

  // --- Corrected to what actually filled: a worse entry, and a smaller size sent.
  await fill(page, 'Notes', 'Filled late on the retest')
  await fill(page, 'Entry', '4394.50')
  await fill(page, 'Volume (lots)', '0.05')
  await dialog(page).getByRole('button', { name: 'Add Trade' }).click()
  await dialogClosed(page)

  // --- The plan is no longer open, and its card no longer offers a second trade.
  expect(await openPlansOf(page)).toHaveLength(0)
  await expect(page.locator('ol > li')).toHaveCount(2)
  await expect(page.locator('ol > li').getByRole('button', { name: 'Record the trade' })).toHaveCount(0)

  // --- The plan still says what he intended.
  await reopen(page, '#plan', async () => {
    await expect(box(page, 'Notes')).toHaveValue('فروش در مقاومت لندن')
    await expect(box(page, 'Entry')).toHaveValue('4394.12')
    await expect(box(page, 'Stop')).toHaveValue('4399.12')
    await expect(box(page, 'Volume (lots)')).toHaveValue(plannedVolume)
  })

  // --- The trade says what happened.
  await reopen(page, '#trade', async () => {
    await expect(box(page, 'Notes')).toHaveValue('Filled late on the retest')
    await expect(box(page, 'Entry')).toHaveValue('4394.50')
    await expect(box(page, 'Volume (lots)')).toHaveValue('0.05')
  })

  // --- And the link is real, on the row the server holds — not inferred from the screen.
  const [, accountId, day] = /accounts\/([^/]+)\/.*?(\d{4}-\d{2}-\d{2})/.exec(page.url()) ?? []
  expect(accountId, `account and day in ${page.url()}`).toBeTruthy()
  const response = await page.request.get(`/api/accounts/${String(accountId)}/days/${String(day)}`)
  const { cards } = (await response.json()) as { cards: { id: string; body: string; from_plan_card_id: string | null }[] }
  // Found by what each one says rather than by kind: a spec names no kind outside the registry either (D-062).
  const plan = cards.find((entry) => entry.body === 'فروش در مقاومت لندن')
  const trade = cards.find((entry) => entry.body === 'Filled late on the retest')
  expect(plan, 'the plan is on the day').toBeDefined()
  expect(trade?.from_plan_card_id).toBe(plan?.id)
})

/**
 * **The other order of events** (5L-B-fix): the trade was recorded first — by the automatic recording, at the entry —
 * and the plan it came from is named afterwards, by one click on the card. Once; the form then says which plan.
 *
 * Which plan fits is the server's answer (`planProposals`, proved in its own tests and against a real tick in
 * `auto-record.integration.test.ts`): it needs the broker's day, and a browser run has no MetaTrader to measure one.
 * So the proposal is stood in for here — for as long as the plan is really still open — and the click, the write and
 * everything the page re-reads are the app's own.
 */
test('a recorded trade is linked to the plan that fits by one click, once, and the plan is no longer open', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Plan link', { risk_pct_max_bp: null, rr_min_hundredths: null })
  const plan = (await postCard(page, goldPlan(accountId, today, 439_500, 10))) as { id: string; occurred_at: string }
  const trade = await postCard(page, { account_id: accountId, kind: 'TRADE', day: today, body: 'Recorded at the entry', timeframe: null })

  // The day is opened before the stand-in answers: `openDayOf` waits for the one button named "#plan", and the proposal names it too.
  await openDayOf(page, accountId, today)
  await page.route('**/api/accounts/*/plan-proposals', async (route) => {
    const open = (await (await page.request.get(`/api/accounts/${accountId}/open-plans`)).json()) as { id: string }[]
    await route.fulfill({ json: open.some((one) => one.id === plan.id) ? [{ trade_id: trade.id, plan_id: plan.id, plan_occurred_at: plan.occurred_at }] : [] })
  })
  await page.reload()
  expect((await openPlansOf(page, accountId)).map((one) => one.id)).toEqual([plan.id])

  // A day opens folded, and a folded card keeps its actions: one button on the day, on the trade and not the plan.
  const proposal = page.locator('[data-plan-proposal]')
  await expect(proposal).toHaveCount(1)
  await expect(proposal).toHaveText(/^Link to your #plan of \d{2}:\d{2}$/)
  await expect(page.locator('ol > li').filter({ hasText: '#trade' }).locator('[data-plan-proposal]')).toHaveCount(1)
  await proposal.click()

  // --- Linked: nothing left to offer, and the plan is no longer open.
  await expect(page.locator('[data-plan-proposal]')).toHaveCount(0)
  await expect.poll(async () => (await openPlansOf(page, accountId)).length).toBe(0)
  const { cards } = (await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { cards: { id: string; from_plan_card_id: string | null }[] }
  expect(cards.find((card) => card.id === trade.id)?.from_plan_card_id).toBe(plan.id)

  // --- And the trade's form says which plan, with nothing left to choose.
  await unfoldAll(page)
  await reopen(page, 'Recorded at the entry', async () => {
    await expect(dialog(page).locator('[data-plan-linked]')).toHaveText(/^From your #plan of \d{2}:\d{2}$/)
    await expect(dialog(page).locator('[data-plan-link]')).toHaveCount(0)
  })
})

/**
 * **The link made from inside the trade's form, then the form saved** (D-536; `data-integrity-reviewer`'s M1). The
 * link gives an untagged trade its plan's setup on the server, while the form on screen still holds the card as it
 * opened — and its save would write that blank back over it. So the form takes the setup from the card the link
 * returns. Red first, against this spec alone: with `onLinkedCard` not passed, the Setup box stayed blank and the
 * saved row's setup was null.
 */
test('a plan linked from the trade’s own form gives it the plan’s setup, and saving the form keeps it', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Plan link setup', { risk_pct_max_bp: null, rr_min_hundredths: null })
  const plan = await postCard(page, { ...goldPlan(accountId, today, 439_500, 10), setup_id: 'SP2L@1.0' })
  const trade = await postCard(page, { account_id: accountId, kind: 'TRADE', day: today, body: 'Recorded at the entry', timeframe: null })
  const setupOf = async (): Promise<string | null | undefined> => {
    const { cards } = (await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { cards: { id: string; setup_id: string | null; from_plan_card_id: string | null; body: string }[] }
    return cards.find((card) => card.id === trade.id && card.from_plan_card_id === plan.id)?.setup_id
  }

  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  await page.locator('ol > li').filter({ hasText: 'Recorded at the entry' }).getByRole('button', { name: 'Edit' }).click()
  const setup = dialog(page).getByLabel('Setup', { exact: true })
  await expect(setup).toHaveValue('')

  await dialog(page).locator('[data-plan-link]').selectOption(plan.id)
  await dialog(page).locator('[data-plan-link-confirm]').click()
  await expect(dialog(page).locator('[data-plan-linked]')).toBeVisible()
  // The row has it, and so does the box he is looking at.
  expect(await setupOf()).toBe('SP2L@1.0')
  await expect(setup).toHaveValue('SP2L@1.0')

  await dialog(page).getByRole('button', { name: 'Save changes' }).click()
  await dialogClosed(page)
  expect(await setupOf()).toBe('SP2L@1.0')
  await expect(page.locator('ol > li').filter({ hasText: 'Recorded at the entry' }).locator('[data-review-line]')).toContainText('Setup SP2L v1.0')
})
