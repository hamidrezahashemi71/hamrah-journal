import { expect, type Page } from '@playwright/test'

import COMMON_EN from '../client/design/locale/en.ts'
import type { CardImage } from '../shared/schemas/card-image.ts'

/**
 * The three helpers every flow spec was carrying its own copy of.
 *
 * Moved here on 11c′ when the round-trip spec would have been the fourth copy of `openADay` — the
 * rule from `shared/no-float-money.test.ts` applied to the e2e folder: two copies is duplication,
 * three is a pattern nobody owns. Moved, not reshaped: the notes that explain each one travelled
 * with it, because every one of them records a flake that has already happened.
 */

/**
 * The account form, opened from the accounts screen **once its list has settled** (13b).
 *
 * Two entry points because the button depends on whether any account exists yet: the empty state
 * offers "Create an account", the toolbar offers "New account".
 *
 * **Chosen after the list has loaded, never during.** While the list loads, `AccountsPage` shows "New
 * account" (`accounts.data?.length !== 0` is true of `null`), then swaps it for "Create an account" when the
 * list arrives empty. The first cut chose by count the moment either was visible, so against an empty
 * journal it could pick "New account" and click a button that had just gone — 13a's first run on a new
 * `data-e2e/`. Proven red with the list served empty after a swept delay: 2 of 21 attempts, both on that
 * button; none after this fix.
 *
 * The order is what makes it unambiguous. The response is awaited, which cannot happen before the first
 * render has put `Loading…` on screen, so waiting for no `Loading…` after it cannot pass early. Then exactly
 * one of the two buttons is asserted, so a screen showing both — or neither — fails here, by name.
 *
 * `#/accounts` explicitly, not `/`: the hash router would otherwise leave us wherever the last
 * session was.
 */
export async function openAccountForm(page: Page): Promise<void> {
  const listed = page.waitForResponse(
    (response) => response.request().method() === 'GET' && new URL(response.url()).pathname === '/api/accounts',
  )
  await page.goto('/#/accounts')
  await listed
  await expect(page.getByText(COMMON_EN.loading, { exact: true }), 'the accounts list has settled').toHaveCount(0)

  const start = page.getByRole('button', { name: 'Create an account', exact: true })
  const add = page.getByRole('button', { name: 'New account', exact: true })
  await expect(start.or(add), 'exactly one way to create an account is offered').toHaveCount(1)
  await ((await start.isVisible()) ? start : add).click()
}

/**
 * A fresh account, which lands on today's day tab by itself. Creating one navigates straight into its
 * current month and day (`AccountsPage.handleCreate`), so there is no tab to click.
 */
export async function openADay(page: Page, name: string): Promise<void> {
  await openAccountForm(page)

  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Broker').fill('FTMO')
  await page.getByLabel('Starting balance').fill('10000.00')
  await page.getByRole('button', { name: /^Create/ }).click()

  /**
   * **Enabled, not merely visible** — and this is the whole of a flake that failed about one run
   * in three.
   *
   * `NewCardBar` is `disabled={dayView.loading}`, so the picker renders *before* the day it
   * belongs to has arrived. `toBeVisible()` passes against that disabled bar, the test carries on,
   * and then `N` — which moves focus to the first picker button — does nothing, because **a
   * disabled button cannot take focus**. The assertion that followed failed, pointing at the
   * keyboard map, which was working correctly the entire time (D-090).
   *
   * The product is deliberately unchanged. Whether pressing `N` during a load should do something
   * better than nothing is a real question and a separate one.
   */
  await expect(page.getByRole('button', { name: '#analysis' })).toBeEnabled()
}

/** A 1x1 PNG — a screenshot that exists, for any spec that needs one. */
export const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

/** A distinct 1x1 GIF, so two staged images are told apart by more than their position. */
export const GIF_BASE64 = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

/**
 * Paste an image into the open card form, as `Ctrl+V` does — dispatched on the textarea, where the
 * caret is, because the listener is on the form and a paste bubbles up to it (D-053).
 *
 * Moved here from `images.spec.ts` on 11d, when the card-interaction spec would have been its second
 * copy. `paste.spec.ts` keeps its own, which takes a target selector because the target is its subject.
 */
export async function pasteImage(page: Page, base64: string, type: string, name: string): Promise<void> {
  await page.evaluate(
    ([data, mime, filename]) => {
      const binary = atob(data ?? '')
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
      const transfer = new DataTransfer()
      transfer.items.add(new File([bytes], filename ?? '', { type: mime ?? '' }))
      document
        .querySelector('textarea')
        ?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true }))
    },
    [base64, type, name],
  )
}

/**
 * The image rows the server stored for the selected day's first card, in the order it returns them —
 * which is the order every view shows them. Read off the API, never the screen: the strip in an open
 * form is the client's own copy (D-060).
 *
 * Moved here on 11e, when the paste-order spec would have been its second copy.
 */
export async function storedImagesOfFirstCard(page: Page): Promise<CardImage[]> {
  const [, accountId, day] = /accounts\/([^/]+)\/.*?(\d{4}-\d{2}-\d{2})/.exec(page.url()) ?? []
  const response = await page.request.get(`/api/accounts/${String(accountId)}/days/${String(day)}`)
  const { cards, images } = (await response.json()) as { cards: { id: string }[]; images: Record<string, CardImage[]> }
  return images[cards[0]?.id ?? ''] ?? []
}

/** Nothing focused, so a bare keypress belongs to the app rather than to a field. */
export async function blur(page: Page): Promise<void> {
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur() })
}

/**
 * Wait until the dialog is really gone — **detached**, not merely hidden.
 *
 * `expect(getByRole('dialog')).toBeHidden()` is not the same thing and is the trap here. Closing a
 * native `<dialog>` removes its `open` attribute *synchronously*, which makes the element
 * `display: none` and drops it out of the accessibility tree at once — so the role query goes to
 * zero while React has still not processed the `close` event into `setComposing(null)`.
 *
 * A test that carried on at that point was acting on a page that still considered a dialog open,
 * so the keyboard map correctly ignored the next keypress and the failure looked like a bug in the
 * app. Exactly D-060's shape: an assertion that passes against the wrong thing.
 *
 * `locator('dialog')` is a CSS query, so it counts attached elements whether visible or not, and
 * reaching zero means React has committed the unmount.
 */
export async function dialogClosed(page: Page): Promise<void> {
  await expect(page.locator('dialog')).toHaveCount(0)
}
