import { expect, type Locator, type Page } from '@playwright/test'

import COMMON_EN from '../client/design/locale/en.ts'
import type { CategoryId } from '../client/features/settings/categories.ts'
import type { CardImage } from '../shared/schemas/card-image.ts'
import { newCardButton } from './kind-row.ts'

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
 *
 * **It unfolds the day, explicitly** (day 17 §5). A day now opens folded, and a folded card shows one line, so
 * every spec that reads a card's content has to open the cards first. That step is written **here, once**, rather
 * than in the thirty specs that call this — and it is a real press of the real control, not a default restored for
 * the suite's benefit: the fold default is the product's, and a test that depended on it was a test that broke when
 * the product changed. Pass `{ unfolded: false }` where the fold state is itself the subject (`fold.spec.ts`).
 */
export async function openADay(page: Page, name: string, options: { unfolded?: boolean } = {}): Promise<void> {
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
  await expect(newCardButton(page, 'ANALYSIS')).toBeEnabled()

  if (options.unfolded !== false) await unfoldAll(page)
}

/**
 * Open every card on the day — the explicit fold step of day 17 §5. Harmless on a day with no cards: the control
 * lives in the sticky header, beside the picker, whether or not anything is folded.
 */
export async function unfoldAll(page: Page): Promise<void> {
  // By its hook, not its name: the Farsi specs read the same cards through the same control (day 17 §5).
  await page.locator('[data-unfold-all]').click()

  // **And wait for the cards to finish opening.** Folding is animated (14c), so for ~200 ms after the press a card
  // is mid-height. A spec that measured a row in that window read a number that was true of no state the card was
  // ever in — which is exactly how `copy-plan.spec.ts`'s "the card keeps its height" first went red here, against a
  // card that had not moved at all. Under reduced motion there is nothing running and this returns at once.
  // An animation that never ends is a decoration, not a card opening — today's tab breathes (FIELD-3, D-639) — so it is
  // not waited for: it would never stop running.
  await page.waitForFunction(() => document.getAnimations().every((animation) =>
    animation.playState !== 'running' || animation.effect?.getTiming().iterations === Infinity))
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
/**
 * **The question a modal with unsaved edits asks on Esc or ×** (D-574) — a modal of its own, stacked on the one asking,
 * so `page.getByRole('dialog')` matches two while it is open.
 */
export function discardPrompt(page: Page) {
  return page.getByRole('dialog', { name: COMMON_EN.discard.title })
}

export async function dialogClosed(page: Page): Promise<void> {
  await expect(page.locator('dialog')).toHaveCount(0)
}

/**
 * **What the #note editor holds, as the body would store it** (NOTE-1A) — its paragraphs' text joined by line breaks,
 * exactly: no whitespace normalised, every blank line kept. A contenteditable has no value for `toHaveValue`, and
 * `toHaveText` collapses spaces — this is the editor's `toHaveValue`, at the same strength.
 */
export async function noteValue(editor: Locator): Promise<string> {
  return editor.evaluate((box) => Array.from(box.children).map((paragraph) => paragraph.textContent).join('\n'))
}

/** The read screen (READ-1): what a click on a card's surface opens since then — the card's pencil is the way to edit. */
export const readScreen = (page: Page): Locator => page.locator('dialog:has([data-read-meta])')

/**
 * What the browser computes for a token, normalised the same way a painted colour is — `toHaveCSS('color', …)` can then
 * hold an element to a token rather than to a literal. Lifted from `theme.spec.ts` on FIELD-1G, its second caller.
 */
export async function tokenColour(page: Page, token: string): Promise<string> {
  return page.evaluate((name) => {
    const probe = document.createElement('span')
    probe.style.color = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    document.body.append(probe)
    const painted = getComputedStyle(probe).color
    probe.remove()
    return painted
  }, token)
}

/**
 * **A card's action pressed where it is** (WRAP-3-LIVE item 3, D-762): on the header when it fits beside the kind chip,
 * or as the «…» menu's own item, which presses the same, still-mounted button. Which one is the card's width's business.
 */
export async function pressCardAction(page: Page, card: Locator, name: string): Promise<void> {
  const inline = card.getByRole('button', { name })
  // Asked again until one way works: the fit can still change while the card settles after a load (a sibling action
  // arriving), and since UX-6A's icons (D-813) a long action can land on either side of that line.
  await expect(async () => {
    if (await inline.isVisible()) return void (await inline.click({ timeout: 2_000 }))
    await card.locator('[data-card-chip]').first().hover()
    await card.locator('[data-card-menu]').first().click()
    const item = page.getByRole('menuitem', { name })
    if (await item.isVisible()) return void (await item.click({ timeout: 2_000 }))
    await page.keyboard.press('Escape')
    throw new Error(`«${name}» is in neither place yet`)
  }).toPass({ timeout: 15_000 })
}

/**
 * **A toast, by what it is** (UX-6B, D-818) — its `key`, as `say({ key, … })` gave it. A toast is drawn inside the
 * newest open modal, else on the page, so this finds it wherever it is. Assert that there is exactly one — the same
 * message twice is one toast, refreshed — and its words on `[data-toast-text]`, which holds them and nothing else
 * (the ✓ and the × are beside it).
 */
export function toastOf(page: Page, key: string): Locator {
  return page.locator(`[data-toast="${key}"]`)
}

/** The nav's own ids (`categories.ts`), never a second list — MOD-1's «افزونه‌ها» was missing from one (FLAKY-4, D-1062). */
export type SettingsCategory = CategoryId

/**
 * **Settings, at one category** (UX-6B, D-819) — `#/settings/<category>`, for the account given (else the last one he
 * was on). Waits for the pane to be that category's.
 */
export async function openSettings(page: Page, category: SettingsCategory, accountId?: string): Promise<void> {
  await page.goto(`/#/settings/${category}${accountId === undefined ? '' : `?account=${encodeURIComponent(accountId)}`}`)
  await expect(page.locator(`[data-settings-pane="${category}"]`)).toBeVisible()
}

/**
 * The category's one «ذخیره» (UX-6B): pressed, and its toast awaited — `Saved.` and exactly one. A toast left from an
 * earlier save is closed first, so the one awaited is this press's and not the last one's.
 */
export async function saveSettings(page: Page, category: SettingsCategory): Promise<void> {
  const toast = toastOf(page, `settings-${category}`)
  if (await toast.count() > 0) await toast.locator('[data-toast-close]').click()
  await expect(toast).toHaveCount(0)
  await page.locator('[data-settings-save]').click()
  await expect(toast).toHaveCount(1)
  await expect(toast).toHaveAttribute('data-toast-tone', 'success')
  await expect(toast.locator('[data-toast-text]')).toHaveText('Saved.')
}

/**
 * **A #plan saves only with a play pressed** (PLAY-1A; the owner's ruling Q4, D-992): a spec that is not about plays
 * presses «Main» — a decision, as he would make it — before it saves a plan through the form. Only while the plan form
 * is open with no play pressed: since HOUG-1 (D-1026) a new plan opens on «Main», so this does nothing on one — it
 * presses only on an old blank plan opened to edit. A play already pressed is never cleared, and a form of another kind
 * has no such group, so the helper does nothing there.
 */
export async function pressAPlayIfAsked(page: Page): Promise<void> {
  const group = page.getByRole('dialog').locator('[data-chips="plan-play"]')
  if ((await group.count()) === 0) return
  if ((await group.getAttribute('data-value')) === '') await group.locator('[data-chip="NONE"]').click()
}
