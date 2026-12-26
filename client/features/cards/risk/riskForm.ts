import type { Direction, RiskDerived, RiskDraft } from './types.ts'

/**
 * **The risk form's contract** — what `useRiskDraft` gives, and the names of its boxes. Moved here whole from
 * `useRiskDraft.ts` (at 250) when the symbol's default came in (RISK-FRAME-1, D-1207), so the hook keeps its own room.
 */

export type RiskFieldName = 'entry' | 'stop' | 'target' | 'volume' | 'riskPct' | 'riskMoney'

export type RiskTexts = Record<RiskFieldName, string>

/**
 * What a kept draft says of its risk beside the boxes' text (D-1255). `unasked`: no percent was asked, so the box is blank by
 * right. `proposed`: the size was the app's own, never his, so it comes back at a new plan's default as it is NOW.
 */
export interface HeldRisk {
  readonly unasked: boolean
  readonly proposed: boolean
  /** The symbol it was proposed for; null before he picked one. */
  readonly symbol: string | null
}

export interface RiskForm {
  readonly draft: RiskDraft
  readonly texts: RiskTexts
  /** `null` when there is no instrument to scale anything by — see `RiskFields`. */
  readonly derived: RiskDerived | null
  readonly setText: (field: RiskFieldName, text: string) => void
  readonly setDirection: (direction: Direction) => void
  /**
   * **An entry that is not his — MetaTrader's quote — goes in alone** (owner's ruling, 2026-10-13, D-540). While there
   * is no stop it seeds none: no stop, no target, no size, because a size worked out from a stop he never chose is a
   * risk figure he may trust by mistake. With a stop of his already there it is the ordinary entry edit (`setText`).
   */
  readonly placeEntry: (text: string) => void
  /**
   * Put a saved draft's raw text back, without replaying it through the recomputation. `scale` is the
   * **restored symbol's** — the caller's to look up, because the instrument this hook was rendered with
   * is the one *before* the restore (D-305). Null parses no price. `held`: what the text alone does not say (D-1255).
   */
  readonly restore: (texts: Partial<RiskTexts>, direction: Direction, scale: number | null, held?: HeldRisk) => void
  /** The draft still stands at its default: no percent, sum or size on it is his (D-1255). */
  readonly atDefault: boolean
  /** To the ceiling as this form reads it now, and following it (D-1256). False, and nothing moved, when it reads none. */
  readonly toCeiling: () => boolean
  /** Everything empty again — what a change of instrument leaves behind. See `RiskFields`. */
  readonly reset: () => void
  /**
   * **A restored draft's prices are waiting for a scale** — its symbol's row has not arrived (D-305). The
   * save refuses while this holds (`positionErrors`), so they are never dropped in silence.
   */
  readonly pricesAwaitingScale: boolean
  /**
   * **He has left the Risk amount box**: show the request the card can record, and size to it — see
   * `settleMoneyRequest`.
   *
   * **A no-op unless he typed in that box since it last settled** — recorded as it happens, never
   * inferred. The first cut asked whether the box's text differed from the request, and that text is
   * stale on two paths `data-integrity-reviewer` found: a restored draft (drafts do not store it) and a
   * form opened before the instruments loaded. On both, merely tabbing through the box re-sized a
   * volume he had typed himself. D-101's lesson, once more: what he did is a fact about this session,
   * not something to reconstruct from the values left behind.
   */
  readonly settleRiskMoney: () => void
  /**
   * **The balance under the percentage changed**: hold the risk he typed — in percent or in money,
   * whichever he typed last — and resize against the new one.
   *
   * Only a parent whose balance is typed needs this: the scratch calculator, where *"what if the
   * account were 20,000?"* is the point (Part 4 §18). A card's balance is the derived one, or the one
   * frozen on it, and never moves while the form is open. Without it the Size shown would still be
   * the size for the previous account — the screen disagreeing with the boxes above it.
   */
  readonly rebase: (balanceMinor: number | null) => void
  /**
   * **The percent is still the symbol's default** (RISK-FRAME-1, D-1207): his frame gave it and he has not touched it — the
   * box says so, «پیش‌فرض نماد» (P2). False with no frame, and once he typed a percent or a size.
   */
  readonly riskFromSymbol: boolean
}
