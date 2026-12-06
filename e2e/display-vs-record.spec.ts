import { expect, test, type Page } from '@playwright/test'

import { getCardKind } from '../shared/card-kinds/index.ts'
import { CARD_KIND_IDS } from '../shared/card-kinds/types.ts'
import type { Card } from '../shared/schemas/card.ts'
import type { Instrument } from '../shared/schemas/instrument.ts'
import { apply, CASES, readForm, type ScreenState } from './form-cases.ts'
import { dialogClosed, openADay, pressAPlayIfAsked, pressCardAction } from './helpers.ts'
import { SHOWN, screenVsRow } from './screen-vs-row.ts'
import { kindRow, newCardButton } from './kind-row.ts'

/**
 * **After a save, every field the form displayed equals the field the row holds — including the
 * fields the human never touched.** `ADDENDUM_display_vs_record.md` §2.
 *
 * `round-trip.spec.ts` compares the screen with itself across a reload, so it asserts *what I typed
 * comes back*. It cannot see a default that is displayed, not saved, and displayed again on reopen —
 * D-120 — because the screen agrees with itself both times. This compares the screen with the **row**.
 *
 * The screen is read at the moment of saving; the row is read from the API, never from the screen. The
 * table of what records what is `screen-vs-row.ts`, by hand, exhaustive both ways.
 */

/** The definitions of the account the page is on (0027: a definition is one account's). */
async function instruments(page: Page): Promise<Instrument[]> {
  const [, accountId] = /accounts\/([^/]+)\//.exec(page.url()) ?? []
  expect(accountId, `account in ${page.url()}`).toBeTruthy()
  return (await (await page.request.get(`/api/accounts/${String(accountId)}/instruments`)).json()) as Instrument[]
}

/** The rows of the day the page is on, from the server. */
async function rowsOfTheDay(page: Page): Promise<Card[]> {
  const [, accountId, day] = /accounts\/([^/]+)\/.*?(\d{4}-\d{2}-\d{2})/.exec(page.url()) ?? []
  expect(accountId, `account and day in ${page.url()}`).toBeTruthy()
  const response = await page.request.get(`/api/accounts/${String(accountId)}/days/${String(day)}`)
  return ((await response.json()) as { cards: Card[] }).cards
}

function expectAgreement(screen: ScreenState, row: Card, rows: readonly Instrument[]): void {
  expect(screen.duplicates, 'two controls share a label').toEqual([])
  expect(screenVsRow(screen, row, rows), 'what the screen showed at save, against the row').toEqual([])
}

test('the table names every card kind', () => {
  expect(Object.keys(SHOWN).sort()).toEqual([...CARD_KIND_IDS].sort())
})

for (const entry of CASES) {
  const definition = getCardKind(entry.kind)

  test(`${definition.hashtag}: ${entry.name} — the row holds what the screen showed`, async ({ page }) => {
    await openADay(page, `Screen and row ${definition.label}`)

    await newCardButton(page, entry.kind).click()
    for (const step of entry.steps) await apply(page, step)

    const screen = await readForm(page)
    await page.getByRole('dialog').getByRole('button', { name: `Add ${definition.label}` }).click()
    await dialogClosed(page)

    // A fresh account, so the day holds exactly the card just saved — asserted, not assumed (§7).
    const rows = await rowsOfTheDay(page)
    expect(rows).toHaveLength(1)
    const [row] = rows
    if (row === undefined) throw new Error('unreachable: length asserted above')
    expectAgreement(screen, row, await instruments(page))
  })
}

/**
 * **A #note saved folded — the row holds what the folded line showed** (UX-13 item 11-1, D-1172). Every e2e runs at
 * 1280 × 720, a small window, where a #note's day and time are ONE line of labelled values; every case above types a time,
 * which opens the boxes, so none of them reads the line. Here nothing opens it: `readForm` reads Day and Time off the
 * line itself, and the row must agree with what it said.
 */
test('#note: saved with its day and time folded — the row holds what the folded line showed', async ({ page }) => {
  const note = getCardKind('NOTE')
  await openADay(page, 'Screen and row folded note')
  await newCardButton(page, 'NOTE').click()
  await apply(page, { label: 'Note', fill: 'The day and time left folded' })
  await expect(page.getByRole('dialog').locator('[data-when-folded]'), 'folded at 1280 × 720').toBeVisible()

  const screen = await readForm(page)
  expect(Object.keys(screen.values), 'Day and Time read off the folded line').toEqual(expect.arrayContaining(['Day', 'Time']))
  await page.getByRole('dialog').getByRole('button', { name: `Add ${note.label}` }).click()
  await dialogClosed(page)

  const rows = await rowsOfTheDay(page)
  expect(rows).toHaveLength(1)
  const [row] = rows
  if (row === undefined) throw new Error('unreachable: length asserted above')
  expectAgreement(screen, row, await instruments(page))
})

/**
 * **`Ctrl+Enter` from inside the Risk amount box saves the settled request** — `data-integrity-reviewer`,
 * 11d, SEVERE. Every recipe above ends a step with `Tab`, so the box always blurred and settled before
 * the save; the chord is UX rule 2's main save path and never leaves the box.
 *
 * At 10,000.00 with a 10.00 stop (worked in `texts.test.ts`): `159.99` records as 1.60%, which is 160.00
 * and 0.16 lot. Unsettled, the row held 1.60% beside the 0.15 lot sized from the typed amount — a size
 * that does not hold the percentage stored next to it.
 */
test('#plan: Ctrl+Enter from inside Risk amount saves the request the card can record', async ({ page }) => {
  await openADay(page, 'Screen and row chord save')

  await newCardButton(page, 'PLAN').click()
  await apply(page, { label: 'Notes', fill: 'Sized in dollars, saved by the chord' })
  // He picks gold: with two instruments the journal no longer picks one for him (D-273, D-305).
  await apply(page, { label: 'Symbol', select: 'XAUUSD' })
  await apply(page, { label: 'Entry', fill: '4394.12' })
  await apply(page, { label: 'Stop', fill: '4384.12' })
  const money = page.getByRole('dialog').getByLabel('Risk amount', { exact: true })
  await money.fill('159.99')
  await pressAPlayIfAsked(page) // PLAY-1A (D-992): a #plan saves with a play pressed
  await money.press('Control+Enter')
  await dialogClosed(page)

  const [row] = await rowsOfTheDay(page)
  expect(row?.risk_pct_bp).toBe(160)
  expect(row?.volume_lots_hundredths, 'the size holds the percentage stored beside it').toBe(16)
})

/**
 * **A restored draft, tabbed through, keeps the volume he typed** — `data-integrity-reviewer`, 11d,
 * MODERATE. A draft stores no Risk amount text, so the restored box was blank beside a Risk % of 0.93 —
 * a screen disagreeing with the row it would save — and leaving that box looked like "money he typed",
 * which re-sized the volume from the percentage.
 *
 * Why these numbers, worked by hand. At 1% the 13.33 stop sizes to floor(10,000 / 1,333) = 0.07 lot, so the
 * volume typed has to be something else — `fill` sends no change when the value is already there, and the
 * first cut of this test typed `0.07` and so typed nothing (found by a probe, 11d). **0.04** lot risks
 * 1,333 × 4 = 53.32, recorded as round(53.32) = 53 bp = 0.53%. Re-sizing from 53 bp is 5,300 / 1,333 = 3.98,
 * floored to **0.03** — so a spurious settle is visible. Untouched, the box reads 53.00 and the volume 0.04.
 */
test('#plan: a restored draft, tabbed through, keeps the volume he typed and shows its request', async ({ page }) => {
  await openADay(page, 'Screen and row restored draft')

  await newCardButton(page, 'PLAN').click()
  // He picks gold: with two instruments the journal no longer picks one for him (D-273, D-305) —
  // and the restore below must bring the prices back at the RESTORED symbol's scale, not none (D-305).
  await apply(page, { label: 'Symbol', select: 'XAUUSD' })
  await apply(page, { label: 'Entry', fill: '4394.12' })
  await apply(page, { label: 'Stop', fill: '4380.79' })
  await expect(page.getByRole('dialog').getByLabel('Volume (lots)', { exact: true })).toHaveValue('0.07')
  await apply(page, { label: 'Volume (lots)', fill: '0.04' })
  // Long enough for the debounced draft write to land (the drafts spec waits the same).
  await page.waitForTimeout(700)
  await page.reload()

  await newCardButton(page, 'PLAN').click()
  const box = (label: string) => page.getByRole('dialog').getByLabel(label, { exact: true })
  await expect(page.getByText(/Restored what you had unsaved/)).toBeVisible()
  await expect(box('Volume (lots)')).toHaveValue('0.04')
  // The percentage that volume came to (D-083) came back with it, before anything is touched.
  await expect(box('Risk %')).toHaveValue('0.53')

  // Through Risk amount without typing in it, as a person moving across the row does.
  await box('Risk %').focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')

  await expect(box('Volume (lots)'), 'leaving an untouched box resized nothing').toHaveValue('0.04')
  await expect(box('Risk amount'), 'the request is shown, not a blank').toHaveValue('53.00')

  await pressAPlayIfAsked(page) // PLAY-1A (D-992): a #plan saves with a play pressed — pressed before the screen is read
  const screen = await readForm(page)
  await page.getByRole('dialog').getByRole('button', { name: 'Add Plan' }).click()
  await dialogClosed(page)
  const [row] = await rowsOfTheDay(page)
  if (row === undefined) throw new Error('the plan is not on the day')
  expectAgreement(screen, row, await instruments(page))
})

/**
 * **A trade recorded from a plan and saved without touching anything.** Every position box on it was
 * filled by the seed, not by a person — the purest form of "the fields the human never touched", and
 * the path 11c″'s SEVERE (D-121) was reachable through.
 */
test('#trade: recorded from a plan and saved untouched — the row holds what the screen showed', async ({ page }) => {
  await openADay(page, 'Screen and row recorded trade')

  await newCardButton(page, 'PLAN').click()
  await apply(page, { label: 'Notes', fill: 'Long from the level' })
  // He picks gold: with two instruments the journal no longer picks one for him (D-273, D-305).
  await apply(page, { label: 'Symbol', select: 'XAUUSD' })
  await apply(page, { label: 'Entry', fill: '4394.12' })
  await apply(page, { label: 'Stop', fill: '4389.12' })
  await pressAPlayIfAsked(page) // PLAY-1A (D-992): a #plan saves with a play pressed
  await page.getByRole('dialog').getByRole('button', { name: 'Add Plan' }).click()
  await dialogClosed(page)

  // From the plan's card: the open-plans strip this pressed left in UX-6A item 3 (D-811).
  await pressCardAction(page, kindRow(page, 'PLAN'), 'Record the trade')
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Record the trade' })).toBeVisible()

  const screen = await readForm(page)
  await page.getByRole('dialog').getByRole('button', { name: 'Add Trade' }).click()
  await dialogClosed(page)

  // Found by its link rather than its kind: a spec names no kind outside the registry either (D-062).
  const trade = (await rowsOfTheDay(page)).find((row) => row.from_plan_card_id !== null)
  if (trade === undefined) throw new Error('the recorded trade is not on the day')
  expectAgreement(screen, trade, await instruments(page))
})
