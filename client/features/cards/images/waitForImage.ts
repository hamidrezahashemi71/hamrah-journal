/**
 * **«منتظر عکس» — the image box armed for the next picture he copies** (SHOT-1 part B, his ruling 2026-11-20 13:17,
 * D-1082). One press arms it; he goes anywhere and copies a picture any way he likes (right-click «Copy image»,
 * Win + Shift + S, MetaTrader's own copy); when the journal has the focus again and the clipboard holds an image that is
 * not the one there at the arming, it lands in the card by itself — one picture per arming. Esc, a second press or
 * leaving the card disarms it. These are the rules, pure; `useWaitForImage.ts` wires them to the page.
 *
 * - **Never a read while off.** A read happens on the press that arms (which is also where the browser asks its
 *   permission, once, as «چسباندن تصویر» asks it), and on a return while armed — never two at once.
 * - **"Newer than the arming"** — the clipboard carries no time, so the picture there at the press is the baseline, by a
 *   digest of its bytes: the same picture read again is not new (he has not copied yet); any other is. With nothing on
 *   it at the press, the first picture is new. (The same picture copied again on purpose stays unseen — said in D-1082.)
 * - **A refusal at the press** (he said no) is said with «چسباندن تصویر»'s sentence and arms nothing; a refusal on a
 *   return (Chrome reads only for a focused page, and a return can be heard a moment before) keeps it armed.
 */
export type WaitState =
  | { readonly phase: 'off' }
  /** The press's own read is on its way. */
  | { readonly phase: 'arming' }
  /** Armed: the digest of the picture there at the press (null: none), and whether a return's read is on its way. */
  | { readonly phase: 'armed'; readonly baseline: string | null; readonly reading: boolean }

export const WAIT_OFF: WaitState = { phase: 'off' }

/** Whether a return (the window's focus, the page shown again) may read the clipboard now. */
export const readsOnReturn = (state: WaitState, page: { readonly focused: boolean; readonly visible: boolean }): boolean =>
  state.phase === 'armed' && !state.reading && page.focused && page.visible

/** What a return's read decides: the picture is new — take it and disarm — or it is not, and the box stays armed. */
export const onReturnRead = (baseline: string | null, read: string | null): 'attach' | 'stay' =>
  read !== null && read !== baseline ? 'attach' : 'stay'

/**
 * **Whose Esc it is.** While armed, an Esc anywhere in the box's own card dialog disarms — and is taken, so the card
 * stays open (the dialog does not close on a key a box took, D-574). Not one meant for a layer above: a menu or a list
 * box (their own), or another dialog stacked over the card (its own).
 */
export interface EscTarget {
  closest: (selector: string) => unknown
}

export const escDisarms = (target: EscTarget | null, boxDialog: unknown): boolean =>
  target !== null && boxDialog !== null && target.closest('dialog') === boxDialog && target.closest('[role="menu"], [role="listbox"]') === null

/** The digest a picture is told apart by — SHA-256 of its bytes, in hex. */
export async function imageSignature(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
