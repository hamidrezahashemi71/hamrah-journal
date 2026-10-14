import type { InstrumentSpec, RiskRefusal } from '../../../../shared/risk.ts'

/**
 * The shapes the risk form is built out of. `PHASE2_PLAN_CARD_SPEC.md` Part 2 §10 and §11.
 *
 * Split out of `recompute.ts` for the same reason `shared/card-kinds/types.ts` and
 * `client/features/cards/kinds/types.ts` exist: the types are read far more often than the rules
 * that transform them, and a reader asking "what is on this form?" should not have to scroll past a
 * state machine to find out.
 *
 * **These are the fields `#plan` and `#trade` share.** §10 gives both kinds the same columns —
 * intended on a plan, actual on a trade — and that symmetry is what makes the later "did I do what I
 * said?" comparison possible. So it must not drift between them, which is easier to hold with one
 * declaration than two.
 */

export type Direction = 'LONG' | 'SHORT'

/** Which of the two a person last typed. Display only — both are always shown (§11). */
export type RiskInputMode = 'MONEY' | 'PERCENT'

/**
 * The form's risk fields, as integers it has already parsed. Prices are scaled by the instrument;
 * nothing here is ever a float (§3).
 *
 * `null` is "not filled in yet", which is a real state the form opens in: §11's defaults table says
 * entry starts **empty** — nothing is guessed — and the rest cannot be derived until it is not.
 */
export interface RiskDraft {
  readonly direction: Direction
  readonly entryScaled: number | null
  readonly stopScaled: number | null
  readonly targetScaled: number | null
  readonly volumeLotsHundredths: number | null
  /** The risk he *asked for*, in basis points: `100` is 1.00%. Stored (§10). */
  readonly riskPctBp: number
  readonly riskInputMode: RiskInputMode
  /**
   * **Whether the human has chosen the target himself. 2R is a seed, not an invariant.**
   *
   * §11's two rows contradict each other: the `stop` row says a stop edit recomputes the target to
   * hold 2R, and the `target` row says a target edit means *"the human is choosing a different
   * reward"*. Both cannot hold once he has moved the target and then nudges the stop. 11a
   * implemented the `stop` row literally and flagged it (D-082); this is the ruling.
   *
   * **The target tracks 2R only until he types in it. After that the target is his** — moving the
   * stop changes the displayed R:R, not the target. The card exists to record what he intended, and
   * an app that silently rewrites a hand-chosen 3R target because he nudged a stop has destroyed
   * the one thing the card is for.
   *
   * **It is form state and not a column, deliberately.** It describes this editing session, not the
   * plan: it answers "has he touched the target *since this form opened*", and storing it would
   * make a card carry a fact about how it was typed rather than what it says. It dies with the form.
   *
   * It opens `true` for a card that already has a target — see `draftFromCard`. The alternative is
   * the exact defect above, one week later: reopening a saved 3R plan, nudging the stop, and
   * watching the target he chose snap back to 2R.
   */
  readonly targetTouched: boolean
}

export interface RiskContext {
  readonly instrument: InstrumentSpec
  /**
   * The account's derived balance. Never stored anywhere (D-003); read, like everything else.
   *
   * **`null` means "not known yet", and it is a different thing from zero.** A prop account really
   * can sit at zero, so the two cannot share a value: `?? 0` would quietly size every position
   * against an account with no money in it and report the refusal as though the stop were too wide.
   *
   * Exactly two figures depend on it — the risk **percentage**, and any volume sized **from** a
   * percentage. The money at risk and the R:R need only the instrument, so they keep working while
   * the balance is unknown, and a trade's typed volume is a fact that never needed it at all.
   */
  readonly balanceMinor: number | null
  /**
   * **The size's weight w** (CTX-1, D-560) — the calculator's alone: every volume sized from a budget is
   * `round_down_to_step(base × w)`. Absent is 1.00 (a card's own form, which sizes nothing by the day's context).
   * **`null` is "not known yet"**: no volume at all, rather than a moment of an unweighted one.
   */
  readonly weightBp?: number | null | undefined
}

/**
 * One edit, carrying its new value.
 *
 * The value rides **with** the field name rather than being applied to the draft first, because three
 * of §11's rules are about the *change*: "stop and target keep their distances and move with it"
 * needs the old entry as well as the new one. A reducer handed an already-updated draft has thrown
 * that away.
 */
export type RiskEdit =
  | { readonly field: 'DIRECTION'; readonly direction: Direction }
  | { readonly field: 'ENTRY'; readonly entryScaled: number | null }
  | { readonly field: 'STOP'; readonly stopScaled: number | null }
  | { readonly field: 'TARGET'; readonly targetScaled: number | null }
  | { readonly field: 'VOLUME'; readonly volumeLotsHundredths: number | null }
  | { readonly field: 'RISK_PCT'; readonly riskPctBp: number }
  | { readonly field: 'RISK_MONEY'; readonly riskMinor: number }

/**
 * What the form shows beside the fields. **Derived on every render, stored nowhere** (§10) — the same
 * discipline as the account balance, for the same reason: a stored copy is a copy that can be wrong.
 *
 * `riskActualMinor` is the realised figure, after the volume was floored — never the intended budget
 * (§5 rule 2). The difference is small and it is the one a person would be misled by.
 */
export interface RiskDerived {
  readonly riskActualMinor: number | null
  readonly riskActualPctBp: number | null
  readonly rrHundredths: number | null
  /** Why no volume could be produced, when that is the reason there is none. */
  readonly refusal: RiskRefusal | null
}
