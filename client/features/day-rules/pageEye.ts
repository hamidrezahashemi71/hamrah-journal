import type { BalanceVeil, PageMoney } from './dayRules.ts'

/**
 * **A page's own eye: what it offers, and what a press does** (STATS-EYE-1, D-1156; the owner's ruling 2026-12-05 — «آمار»
 * gets its own show / hide). One table of states, the rule's facts (`off`, `revealed` — the rule's alone) and the page's
 * own hide (`PageMoney`):
 *
 * | the rule          | a look | the page | drawn  | the eye offers                                  |
 * |-------------------|--------|----------|--------|-------------------------------------------------|
 * | shows             | —      | by-rule  | money  | Hide — the page's own hide, no look touched     |
 * | shows             | —      | hidden   | ••••   | Show — the page's hide off; no look             |
 * | hides or failed   | no     | either   | ••••   | Show — the page's hide off AND the look, counted once, the header's own |
 * | hides or failed   | yes    | by-rule  | money  | Hide — the page's own hide; the look stays      |
 * | hides or failed   | yes    | hidden   | ••••   | Show — the page's hide off; no second look      |
 * | read on its way, another account's, none | any | any | •••• | no eye: a look here would lift the wrong one |
 *
 * Never a way around the rule: "Show" lifts a hidden balance only by the same look the month header takes (D-667), counted
 * for the day review once; "Hide" never ends a look — the day page keeps what he lifted.
 */
export interface PageEyeOffer {
  readonly offers: 'show' | 'hide'
  /** The page's money after the press. */
  readonly money: PageMoney
  /** Whether the press takes the look — only while the rule hides the balance and he has not looked. */
  readonly look: boolean
}

/** What the eye offers now — null where no eye is drawn. `veil` is read under the page's own hide (`PageMoneyContext`). */
export function pageEyeOf(veil: Pick<BalanceVeil, 'canLook' | 'off' | 'revealed' | 'veiled'>): PageEyeOffer | null {
  if (!veil.canLook) return null
  if (!veil.veiled()) return { offers: 'hide', money: 'hidden', look: false }
  return { offers: 'show', money: 'by-rule', look: veil.off && !veil.revealed }
}

/** A press: the page's money as offered, and the look when the offer holds one. Nothing else — never `hide()`. */
export function pressPageEye(offer: PageEyeOffer, veil: Pick<BalanceVeil, 'reveal'>, onMoney: (money: PageMoney) => void): void {
  onMoney(offer.money)
  if (offer.look) veil.reveal()
}
