import { expect, test, type Page } from '@playwright/test'

import { getCardKind } from '../shared/card-kinds/index.ts'
import { CARD_KIND_IDS, type CardKindId } from '../shared/card-kinds/types.ts'
import { dialogClosed, openADay } from './helpers.ts'

/**
 * **Type every field through the DOM, save, reload, and read every field back.**
 *
 * The one thing he does every day, and until 11c′ the one thing no test did. D-097, D-101 and
 * D-102 were three instances of a single defect — *absence encoded as a value the domain accepts* —
 * and each was invisible below the form, because the value that arrived was valid: a null target,
 * a nulled direction, a zero balance. Unit and integration tests call the API directly, so they
 * never see what the form dropped on the way. The existing e2e specs assert what they were told to.
 * All six sessions' worst defects were found by a person in a browser.
 *
 * ## What is compared, and why it is not what the recipe typed
 *
 * The recipe says what to type. The assertion is about **what was on screen** at the moment of
 * saving — every labelled control in the dialog, read off the DOM — against what is on screen when
 * the same card is reopened after a reload. Comparing against the recipe would test the recipe;
 * comparing screen to screen tests the round trip, including every box the form recomputed on its
 * own (§11), which is where D-097 and D-101 both lived.
 *
 * ## The precondition is asserted, not assumed (ARCHITECTURE.md §7)
 *
 * A draft restores the same values from `localStorage`, so a reload could pass this test with the
 * server holding nothing. `localStorage` is cleared before the reload, and the spec asserts the
 * draft notice is absent — the values provably came back from the API.
 */

type Step = { readonly label: string; readonly fill: string } | { readonly label: string; readonly select: string }

interface RoundTripCase {
  readonly kind: CardKindId
  readonly name: string
  readonly steps: readonly Step[]
}

/** Every kind's time box is typed as bare digits, so `normaliseTimeInput` is in the loop too. */
const TIME: Step = { label: 'Time', fill: '1430' }

/**
 * One entry per case, **at least one per kind** — asserted below against `CARD_KIND_IDS`, so a
 * sixth kind with no recipe fails this spec rather than arriving uncovered.
 *
 * Values are typed in the format the form writes back (`0.50`, not `0.5`). A reformatted number is
 * not data loss, and a round-trip test that flagged it would be a test people learn to ignore.
 */
const CASES: readonly RoundTripCase[] = [
  {
    kind: 'ANALYSIS',
    name: 'every field',
    steps: [
      { label: 'Entry', fill: 'XAUUSD روند صعودی، منتظر پولبک' },
      { label: 'Timeframe', select: 'H4' },
      TIME,
    ],
  },
  {
    kind: 'PLAN',
    name: 'every field, sized by risk and then by hand',
    steps: [
      { label: 'Notes', fill: 'فروش در مقاومت لندن' },
      { label: 'Symbol', select: 'XAUUSD' },
      { label: 'Direction', select: 'SHORT' },
      { label: 'Timeframe', select: 'M15' },
      { label: 'Entry', fill: '4394.12' },
      { label: 'Stop', fill: '4399.12' },
      { label: 'Target', fill: '4380.00' },
      { label: 'Risk %', fill: '0.50' },
      { label: 'Risk amount', fill: '30.00' },
      // Last, so D-083 is in the loop: a typed volume writes back the percentage it really risks.
      { label: 'Volume (lots)', fill: '0.08' },
      TIME,
    ],
  },
  {
    /**
     * D-101's exact shape: a direction and a percentage, and no price at all. The first cut of
     * `positionPayload` nulled both on the way out, with no error, because neither is ever
     * "unparseable". This case is what would have caught it.
     */
    kind: 'PLAN',
    name: 'a direction and a risk, no prices yet',
    steps: [
      { label: 'Notes', fill: 'منتظر لندن' },
      { label: 'Direction', select: 'SHORT' },
      { label: 'Risk %', fill: '2.00' },
      TIME,
    ],
  },
  {
    /**
     * **The Symbol box must never show what the save will not write** (11c″). Neither of these two
     * cases touches Symbol, which is exactly what every case above did — and why none of them could
     * see that a new plan displayed `XAUUSD` and saved no symbol at all, reopening as `—`.
     *
     * Words only: no position, so no symbol — on screen at save, and after the reload.
     */
    kind: 'PLAN',
    name: 'words only, Symbol never touched',
    steps: [{ label: 'Notes', fill: 'منتظر لندن، هنوز معامله‌ای نیست' }, TIME],
  },
  {
    /** One price and nothing else: a position, so the symbol is the single instrument, and is written. */
    kind: 'PLAN',
    name: 'an entry only, Symbol never touched',
    steps: [{ label: 'Notes', fill: 'Sell zone' }, { label: 'Entry', fill: '4394.12' }, TIME],
  },
  {
    kind: 'TRADE',
    name: 'every field',
    steps: [
      { label: 'Notes', fill: 'Filled on the retest' },
      { label: 'Symbol', select: 'XAUUSD' },
      { label: 'Direction', select: 'SHORT' },
      { label: 'Timeframe', select: 'M5' },
      { label: 'Entry', fill: '4394.12' },
      { label: 'Stop', fill: '4399.12' },
      { label: 'Target', fill: '4380.00' },
      { label: 'Volume (lots)', fill: '0.03' },
      TIME,
    ],
  },
  {
    kind: 'RESULT',
    name: 'every field',
    steps: [
      { label: 'Profit', fill: '125.50' },
      { label: 'Loss', fill: '12.25' },
      { label: 'Entry', fill: 'بسته شد در تارگت اول' },
      TIME,
    ],
  },
  {
    kind: 'NOTE',
    name: 'every field',
    steps: [{ label: 'Note', fill: 'جلسه نیویورک آرام بود' }, TIME],
  },
]

/**
 * Every labelled control in the dialog, as `label → value`.
 *
 * Read through `label[for]`, which is how `Field` associates every control it renders, so a new box
 * added to any form is swept in without this spec being edited — the point of reading the screen
 * rather than a list. Duplicate labels are returned rather than silently collapsed: two boxes with
 * one name would make half of this comparison meaningless (D-098 was exactly that).
 */
async function readForm(page: Page): Promise<{ values: Record<string, string>; duplicates: string[] }> {
  return page.getByRole('dialog').evaluate((dialog) => {
    const values: Record<string, string> = {}
    const duplicates: string[] = []

    for (const label of Array.from(dialog.querySelectorAll('label'))) {
      const control = label.htmlFor === '' ? null : document.getElementById(label.htmlFor)
      const readable =
        control instanceof HTMLInputElement ||
        control instanceof HTMLTextAreaElement ||
        control instanceof HTMLSelectElement
      if (!readable || control.type === 'file') continue

      const name = (label.textContent ?? '').trim()
      if (Object.hasOwn(values, name)) duplicates.push(name)
      values[name] = control.value
    }

    return { values, duplicates }
  })
}

async function apply(page: Page, step: Step): Promise<void> {
  const control = page.getByRole('dialog').getByLabel(step.label, { exact: true })
  if ('select' in step) {
    await control.selectOption(step.select)
    return
  }
  await control.fill(step.fill)
  // Blur, as a person moving to the next box does — the time field normalises on blur (D-079).
  await control.press('Tab')
}

test('every card kind has a round-trip case', () => {
  expect([...new Set(CASES.map((entry) => entry.kind))].sort()).toEqual([...CARD_KIND_IDS].sort())
})

for (const entry of CASES) {
  test(`${getCardKind(entry.kind).hashtag}: ${entry.name} survives save and reload`, async ({ page }) => {
    const definition = getCardKind(entry.kind)
    await openADay(page, `Round trip ${definition.label}`)

    await page.getByRole('button', { name: definition.hashtag }).click()
    for (const step of entry.steps) await apply(page, step)

    const typed = await readForm(page)
    expect(typed.duplicates, 'two controls share a label').toEqual([])
    // Every box the recipe touched is really on the form — otherwise a renamed label would make
    // the comparison below pass by comparing nothing.
    for (const step of entry.steps) expect(Object.keys(typed.values)).toContain(step.label)

    await page.getByRole('dialog').getByRole('button', { name: `Add ${definition.label}` }).click()
    await dialogClosed(page)

    // The draft would restore the same values from the browser. Gone, so only the server can.
    await page.evaluate(() => { localStorage.clear() })
    await page.reload()

    await expect(page.locator('ol > li')).toHaveCount(1)
    await page.locator('ol > li').getByRole('button', { name: 'Edit' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByText(/Restored what you had unsaved/)).toHaveCount(0)

    const reopened = await readForm(page)
    // Compared field by field over what was on screen at save. Reopening adds "Happened on", which
    // a new card does not show (D-049), so the saved side is the one iterated.
    for (const [label, value] of Object.entries(typed.values)) {
      expect(reopened.values[label], `"${label}" after reload`).toBe(value)
    }
  })
}
