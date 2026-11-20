import { expect, test, type Page } from '@playwright/test'

import { CARD_KINDS, getCardKind } from '../shared/card-kinds/index.ts'
import { CARD_KIND_IDS } from '../shared/card-kinds/types.ts'
import { apply, CASES, readForm } from './form-cases.ts'
import { dialogClosed, openADay } from './helpers.ts'
import { newCardButton } from './kind-row.ts'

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
 * **What it cannot see** (11c″, and the reason `display-vs-record.spec.ts` exists): a default that
 * is displayed, saved as nothing, and displayed again on reopen. The screen agrees with itself both
 * times. The recipes and the screen reader are shared with that spec, in `form-cases.ts`.
 *
 * ## The precondition is asserted, not assumed (ARCHITECTURE.md §7)
 *
 * A draft restores the same values from `localStorage`, so a reload could pass this test with the
 * server holding nothing. `localStorage` is cleared before the reload, and the spec asserts the
 * draft notice is absent — the values provably came back from the API.
 */

/**
 * **The direction and language the page is in — asserted where they matter, not only at the gate** (12b-3, §7's
 * third standing rule). D-166: clearing all of `localStorage` before the reload also cleared the run's pins, so the
 * reloaded half of every `e2e-rtl` case ran left to right from 12b, while `rtl.setup.ts` — checked once, before the
 * first spec — stayed green. The comparison below now includes the document's mode, so a case that loses its
 * direction fails on the spot instead of passing in the wrong one.
 */
async function documentMode(page: Page): Promise<{ dir: string | null; lang: string | null }> {
  return page.locator('html').evaluate((html) => ({ dir: html.getAttribute('dir'), lang: html.getAttribute('lang') }))
}

/** Every kind he writes with a form; a kind only a sync writes (`#balance`, 23B-4) has no form to round-trip. */
test('every card kind he writes has a round-trip case', () => {
  const written = CARD_KIND_IDS.filter((id) => CARD_KINDS[id].entry === 'form')
  expect([...new Set(CASES.map((entry) => entry.kind))].sort()).toEqual([...written].sort())
})

for (const entry of CASES) {
  test(`${getCardKind(entry.kind).hashtag}: ${entry.name} survives save and reload`, async ({ page }) => {
    const definition = getCardKind(entry.kind)
    await openADay(page, `Round trip ${definition.label}`)

    await newCardButton(page, entry.kind).click()
    for (const step of entry.steps) await apply(page, step)

    const typed = await readForm(page)
    const savedIn = await documentMode(page)
    expect(typed.duplicates, 'two controls share a label').toEqual([])
    // Every box the recipe touched is really on the form — otherwise a renamed label would make
    // the comparison below pass by comparing nothing.
    for (const step of entry.steps) expect(Object.keys(typed.values)).toContain(step.label)

    await page.getByRole('dialog').getByRole('button', { name: `Add ${definition.label}` }).click()
    await dialogClosed(page)

    // The draft would restore the same values from the browser. Gone, so only the server can — the drafts
    // alone. Clearing all of `localStorage` also cleared the run's language and direction pins, so from
    // 12b-2 the reloaded half ran in Farsi, and in `e2e-rtl` it had been running left to right (D-166).
    await page.evaluate(() => {
      for (const key of Object.keys(localStorage)) if (key.startsWith('hamrah:card-draft:')) localStorage.removeItem(key)
    })
    await page.reload()

    await expect(page.locator('ol > li')).toHaveCount(1)
    expect(await documentMode(page), 'the reloaded page is in the direction and language the card was saved in').toEqual(
      savedIn,
    )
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
