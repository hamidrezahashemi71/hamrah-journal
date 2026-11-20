import { expect, test, type Page } from '@playwright/test'

import { dialogClosed, openADay } from './helpers.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **D-120, asserted against the control that actually ships** — 13b-2.
 *
 * The rule is old and the assertion is not: *an untouched Direction shows nothing selected, never the
 * first option.* A dropdown sitting on `Long` for a plan that is only words is the app asserting
 * something the trader never said — and saving nothing, so the screen and the row disagreed
 * (`ADDENDUM_display_vs_record.md` §3).
 *
 * Until today that rule was proved against a **native `<select>`** that was about to be replaced.
 * D-149, D-182 and D-189 each recorded the same gap in the same words: *"the untouched-Direction rule
 * is still the thing to assert first when it lands."* This is that assertion, against
 * `@radix-ui/react-select`.
 *
 * `positionRules.test.ts` holds the same rule one layer down, on `shownPosition`, where it is pure and
 * cheap. That test cannot see a component that ignores what it is handed, which is exactly what a swap
 * puts at risk — so the rule is held in both places on purpose, and neither is redundant.
 *
 * The other two cases here are the seams D-149 said to **assert rather than assume** when the swap
 * landed: where the menu renders relative to a modal `<dialog>`'s top layer, and whether Radix's
 * capture-phase `Escape` closes the card form along with its own list.
 */

const dialog = (page: Page) => page.getByRole('dialog')
const direction = (page: Page) => dialog(page).getByLabel('Direction', { exact: true })

/** A fresh account's day with a `#plan` form open and nothing typed into it. */
async function openAPlan(page: Page, name: string): Promise<void> {
  await openADay(page, name)
  await newCardButton(page, 'PLAN').click()
  await expect(dialog(page)).toBeVisible()
}

test('an untouched Direction shows nothing selected, not the first option', async ({ page }) => {
  await openAPlan(page, 'Untouched direction')

  /**
   * The value, not the words. The trigger renders the *label* — `Short`, or `فروش` under Farsi — while
   * the row stores `SHORT`, so `data-value` is what the display-vs-record net compares and what this
   * asserts. Empty is the whole point: nothing has been said.
   */
  await expect(direction(page), 'nothing is selected before anything is touched').toHaveAttribute('data-value', '')

  /**
   * And what a person actually sees: the em dash the app uses for "empty on purpose" everywhere else.
   *
   * `toContainText`, because the trigger holds the arrow glyph as well as the value — asserting the
   * exact string would be asserting the presence of a decoration, and would break the day the arrow
   * changes shape without anything about D-120 having moved.
   */
  await expect(direction(page)).toContainText('—')

  /**
   * Named explicitly rather than left to the emptiness check above. `LONG` is the draft's own seed
   * (`initialDraft`) and therefore the exact value a regression would surface here — D-120 was never
   * "some value appeared", it was "the first option appeared".
   */
  await expect(direction(page), 'the first option has not been chosen for him').not.toContainText(/Long/i)
})

test('the menu opens inside the dialog, above it, and a choice taken there lands in the box', async ({ page }) => {
  await openAPlan(page, 'Direction menu layer')

  /**
   * **The top-layer seam** (D-149). Radix's `Select.Portal` defaults to `document.body`, which sits
   * *below* a modal `<dialog>`'s top layer — a portalled menu would open invisibly, behind the form it
   * belongs to. `SelectMenu` renders its content in place for that reason.
   *
   * Asserted by use rather than by geometry: an option that can be seen *and clicked*, whose choice
   * then reaches the box, is above the dialog. A `toBeVisible` alone would pass on an element that is
   * painted under the backdrop.
   */
  await direction(page).click()
  const short = page.getByRole('option', { name: 'Short', exact: true })
  await expect(short, 'the list is on screen, not behind the dialog').toBeVisible()

  await short.click()
  await expect(direction(page), 'the choice reached the box').toHaveAttribute('data-value', 'SHORT')
  await expect(direction(page)).toContainText('Short')
})

test('Escape closes the menu and leaves the card form open', async ({ page }) => {
  await openAPlan(page, 'Direction menu escape')

  /**
   * **The `Escape` seam** (D-149). Radix stops the key in the capture phase to close its own list. The
   * question that had to be asserted rather than assumed is whether the native `<dialog>` hears it too
   * — because if it does, one press throws away the note and the screenshots he had pasted, which is
   * the expensive half (`Dialog`'s `dismiss="explicit"` exists for exactly that).
   */
  await direction(page).click()
  await expect(page.getByRole('option', { name: 'Short', exact: true })).toBeVisible()

  await page.keyboard.press('Escape')

  await expect(page.getByRole('option', { name: 'Short', exact: true }), 'the list closed').toHaveCount(0)
  await expect(dialog(page), 'and the card form did not close with it').toBeVisible()

  // The second press is the one that belongs to the form — and, nothing being typed in it, closes it (D-538).
  await page.keyboard.press('Escape')
  await dialogClosed(page)
})
