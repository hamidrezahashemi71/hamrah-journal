import { useState } from 'react'

import type { InstrumentSpec } from '../../../../shared/risk.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import type { CardSeed } from '../kinds/types.ts'
import { DEFAULT_RISK_PCT_BP, followDefault, initialDraft, opensAtDefault, readsDefault, sizedByHim, type RiskDefault } from './defaultRisk.ts'
import { parsePositiveScaled } from './format.ts'
import { editFor, replayOf } from './editFor.ts'
import { applyEdit, derive, settleMoneyRequest } from './recompute.ts'
import { placeEntryKeepingStop } from './quoteEntry.ts'
import { draftFromTexts, openingDraft, pricesFromTexts } from './draftFrom.ts'
import { recordedPctBp, riskTextsOf, shownTextsOf, textsAfterEdit, textsFor, type TextOwnership } from './texts.ts'
import { applyUnpriced } from './unpriced.ts'
import type { RiskFieldName, RiskForm, RiskTexts } from './riskForm.ts'
import type { Direction, RiskContext, RiskDraft } from './types.ts'

/**
 * The risk form's state: one `RiskDraft` of integers, and the text of each box beside it.
 *
 * ## Why the text is held as well as the value
 *
 * The draft is the single source of truth, and every box's text is re-derived from it after each
 * edit — that is what makes stop, target and volume **move on screen** when the entry moves, which
 * is Part 2 §11's whole recomputation table.
 *
 * The one exception is the box being typed in, which keeps its raw text. Without that, typing
 * `4394.1` would be parsed to `439410` and re-rendered as `4394.10`, putting a `0` under his caret
 * that he did not type. The rule in one line: **the draft owns every box except the one with the
 * caret in it.**
 *
 * ## Nothing derived is stored
 *
 * `derive()` runs during render, never in an effect and never into state — the risk, the percentage
 * and the R:R are functions of the draft, exactly as the account balance is a function of the
 * result cards (D-003). Storing them would be the same defect one level down.
 */

const EMPTY_TEXTS: RiskTexts = {
  entry: '',
  stop: '',
  target: '',
  volume: '',
  riskPct: '',
  riskMoney: '',
}

export type { RiskFieldName, RiskForm, RiskTexts } from './riskForm.ts'

/** No frame: §11's 1.00 %, no label. */
export interface UseRiskDraftOptions {
  /** The instrument the prices are scaled by, or null when none could be resolved. */
  readonly instrument: InstrumentSpec | null
  /**
   * The balance the risk percentage is measured against, or `null` when it is not known yet.
   *
   * On a new card this is the account's derived balance. On an existing one it is the card's own
   * `balance_at_plan_minor` — the denominator that was current when the plan was made (Part 3 §14).
   * Recomputing against today's balance would report a percentage that was never true.
   *
   * **Null is not zero.** A prop account can be at zero, so the two cannot share a value; see
   * `RiskContext.balanceMinor` for which figures go quiet when it is unknown.
   */
  readonly balanceMinor: number | null
  /** The saved card being edited, or a new card's seed (`record.ts`), or undefined for a blank one. */
  readonly card: Card | CardSeed | undefined
  /** The size's weight for a direction, the calculator's alone (`RiskContext.weightBp`, CTX-1): absent 1.00, null not known yet. */
  readonly weightOf?: (direction: Direction) => number | null
  /**
   * The percent a new draft starts at, and whether the symbol's frame gave it (`riskDefaultOf`). Absent: §11's 1.00 %. An
   * untouched new draft follows it when it moves (`followDefault`); a saved card's own percent never does.
   */
  readonly riskDefault?: RiskDefault
}

const NO_FRAME: RiskDefault = { bp: DEFAULT_RISK_PCT_BP, fromSymbol: false }

const atDefault = (context: RiskContext | null, at: RiskDefault | null): RiskContext | null =>
  context === null ? null : { ...context, budgetMinor: at?.ceiling?.budgetMinor ?? null }

export function useRiskDraft({ instrument, balanceMinor, card, weightOf, riskDefault = NO_FRAME }: UseRiskDraftOptions): RiskForm {
  // No instrument, no scale, and no stand-in (D-305): this was `?? HUNDREDTHS_SCALE`, gold's price scale by coincidence.
  const scale = instrument?.price_scale ?? null
  const opening: RiskContext | null = instrument === null ? null : { instrument, balanceMinor }
  // RISK-FRAME-1 (D-1207): the default it started at, while it still reads it; null — his own figure, a saved card's or a seed's.
  const [startedAt, setStartedAt] = useState<RiskDefault | null>(() => (opensAtDefault(card) ? riskDefault : null))
  const [first] = useState<RiskDraft>(() => openingDraft(card, atDefault(opening, startedAt), riskDefault.bp))
  const [draft, setDraft] = useState<RiskDraft>(first)
  // The weight is the direction's (CTX-1), so it is read after the draft: a flip re-weighs on the next render.
  const weightBp = weightOf?.(draft.direction)
  /** What HE sizes by: his percent, his money, his lots. */
  const his: RiskContext | null = opening === null ? null : { ...opening, weightBp }
  // The ceiling's own money while the draft still stands at it (SIZE-CEIL-1, D-1255).
  const context = atDefault(his, readsDefault(draft, startedAt) ? startedAt : null)
  // The boxes' text needs only the balance, which is known with or without an instrument (D-305).
  const balance = { balanceMinor }
  const [texts, setTexts] = useState<RiskTexts>(() => textsFor(first, scale, balance))
  /** Whether the Risk amount box holds money he typed and has not left yet. See `settleRiskMoney`. */
  const [moneyTyped, setMoneyTyped] = useState(false)
  /** Whose text each box shows — set by what he does, never inferred (`TextOwnership`, D-305). */
  const [owned, setOwned] = useState<TextOwnership>('NONE')
  const own = (level: TextOwnership): void => { setOwned((current) => (current === 'ALL' ? 'ALL' : level)) }
  /**
   * **A restored draft's price text, held until its symbol's scale is known** (`data-integrity-reviewer`,
   * day 22). Restored before the instruments table arrived, the prices could not be parsed — and showing
   * the text beside a draft with no prices was the screen and the save disagreeing. So they wait here,
   * off screen, and are parsed the render the scale appears.
   */
  const [pendingPrices, setPendingPrices] = useState<Pick<RiskTexts, 'entry' | 'stop' | 'target'> | null>(null)
  if (pendingPrices !== null && scale !== null) {
    // React's "adjust state while rendering" pattern: one extra render, never an effect's flash of blanks.
    setPendingPrices(null)
    setOwned('ALL')
    setDraft((current) => ({ ...current, ...pricesFromTexts(pendingPrices, scale) }))
    setTexts((current) => ({ ...current, ...pendingPrices }))
  }

  /**
   * **The Risk amount box is derived at render, except while he is typing in it.** It is a function of
   * the draft and the balance (`textsFor`), so a stored copy could only ever be stale — and it was: a
   * restored draft left it blank, and a form opened before the instruments arrived never filled it in.
   */
  const shownTexts = shownTextsOf({ texts, owned, moneyTyped, draft, scale, context: balance })

  /** The draft at the default as it is now: its percent, its lots, and the two boxes that say them. */
  function moveToDefault(): void {
    const to = atDefault(his, riskDefault)
    const moved = to === null ? { ...draft, riskPctBp: riskDefault.bp } : applyEdit(draft, { field: 'RISK_PCT', riskPctBp: riskDefault.bp }, to)
    const fresh = textsFor(moved, scale, balance)
    setDraft(moved)
    setTexts((current) => ({ ...current, volume: fresh.volume, riskPct: fresh.riskPct }))
  }
  // Not while a restored draft's prices wait for their scale: they are not in the draft yet, and the lots need them.
  const followed = pendingPrices === null ? followDefault(draft, startedAt, riskDefault) : { startedAt, moves: false }
  if (followed.startedAt !== startedAt) {
    // React's "adjust state while rendering": a symbol picked, another after `reset`, a late account, a new ceiling — the untouched draft moves.
    setStartedAt(followed.startedAt)
    if (followed.moves) moveToDefault()
  }

  // CTX-1: the weight moved — a direction flipped, a context set, a news window opened — so the size follows by the
  // same replay a new balance gets. Only the size's boxes are rewritten: a price he is typing is left as it is.
  const [weighedBy, setWeighedBy] = useState(weightBp)
  if (weighedBy !== weightBp) {
    setWeighedBy(weightBp)
    if (context !== null) {
      const reweighed = applyEdit(draft, replayOf(draft, shownTexts.riskMoney), context)
      const fresh = textsFor(reweighed, context.instrument.price_scale, context)
      setDraft(reweighed)
      setTexts((current) => ({ ...current, volume: fresh.volume, riskPct: fresh.riskPct }))
    }
  }

  function apply(field: RiskFieldName, text: string): void {
    setMoneyTyped(field === 'riskMoney')
    // A percent, a sum or a size he typed is his from here, and moves with nothing — even one equal to the default.
    const typed = field === 'volume' || field === 'riskPct' || field === 'riskMoney'
    if (typed) setStartedAt(null)
    const by = typed ? his : context
    own(field === 'entry' || field === 'stop' || field === 'target' ? 'ALL' : 'RISK')
    // No instrument means no scale: the price boxes are inert, and nothing is sized. The edits that need
    // no scale still reach the draft — keeping only the text here saved a Risk % he never saw (D-305).
    if (by === null) {
      setDraft((current) => applyUnpriced(current, editFor(field, text, null), balanceMinor))
      setTexts({ ...shownTexts, [field]: text })
      return
    }

    const next = applyEdit(typed && field === 'volume' ? sizedByHim(draft, startedAt) : draft, editFor(field, text, by.instrument.price_scale), by)
    setDraft(next)
    // Only the boxes whose value moved are written again — never the one holding the caret (UX-12 item 2, DS P7).
    setTexts(textsAfterEdit({ shown: shownTexts, before: draft, after: next, field, text, scale, balance }))
  }

  const derived = context === null ? null : derive(draft, context)
  // No percent asked: the box says what his lots come to, as the save records it (`recordedPctBp`, D-1255).
  const asRecorded = draft.riskPctBp !== null ? {} : riskTextsOf(recordedPctBp(draft, derived), balance)
  return {
    draft,
    texts: { ...shownTexts, ...asRecorded },
    pricesAwaitingScale: pendingPrices !== null,
    derived,
    atDefault: readsDefault(draft, startedAt),
    toCeiling: () => {
      if (riskDefault.ceiling === undefined) return false
      setStartedAt(riskDefault)
      moveToDefault()
      return true
    },
    riskFromSymbol: readsDefault(draft, startedAt) && startedAt.fromSymbol,
    setText: apply,
    // The quote's entry moves only the entry: the stop and target boxes keep his text (WRAP-1 item 1).
    placeEntry: (text) => {
      if (context === null) return apply('entry', text)
      own('ALL')
      const next = placeEntryKeepingStop(draft, parsePositiveScaled(text, context.instrument.price_scale, 'price'), context)
      setDraft(next)
      setTexts({ ...textsFor(next, context.instrument.price_scale, context), entry: text, stop: shownTexts.stop, target: shownTexts.target })
    },
    setDirection: (direction) => {
      // §11's table does not list `direction`, so it recomputes nothing — silently mirroring two
      // prices he typed because he corrected a dropdown is the form fighting him (D-082). A stop
      // left on the wrong side is refused loudly at the schema, where he can see it.
      setDraft((current) => ({ ...current, direction }))
    },
    restore: (restored, direction, restoredScale, held) => {
      setMoneyTyped(false)
      const merged = { ...EMPTY_TEXTS, ...restored }
      const waiting = restoredScale === null && [merged.entry, merged.stop, merged.target].some((text) => text.trim() !== '')
      setPendingPrices(waiting ? { entry: merged.entry, stop: merged.stop, target: merged.target } : null)
      setOwned(waiting ? 'RISK' : 'ALL')
      const back = draftFromTexts(merged, direction, restoredScale, held?.unasked)
      // What was on screen comes back as it was, never moved to a default — but for a new plan's size he never typed: it follows
      // the ceiling again, as it is now, and holds while none is read (`followDefault`, D-1255).
      setStartedAt(held?.proposed === true ? { bp: back.riskPctBp, fromSymbol: false, ...(held.symbol === null ? {} : { symbol: held.symbol }), ceiling: { budgetMinor: null } } : null)
      setDraft(back)
      setTexts(merged)
    },
    reset: () => {
      // A new instrument: prices restored for the old one are not his prices on this one.
      setPendingPrices(null)
      setMoneyTyped(false)
      const empty = initialDraft(draft.direction, riskDefault.bp)
      setStartedAt(riskDefault)
      setDraft(empty)
      setTexts(textsFor(empty, scale, balance))
    },
    settleRiskMoney: () => {
      if (!moneyTyped) return
      // With no balance there is no percentage to settle to: the typed money is its own budget, so the
      // box keeps showing it — clearing the flag here first blanked it, and the next account size typed
      // into the calculator then re-sized at 1.00% instead of his money (`data-integrity-reviewer`, 11d).
      if (context === null || context.balanceMinor === null) return
      setMoneyTyped(false)
      own('RISK')
      const settled = settleMoneyRequest(draft, context)
      setDraft(settled)
      setTexts(textsFor(settled, context.instrument.price_scale, context))
    },
    rebase: (nextBalanceMinor) => {
      if (instrument === null) return
      setMoneyTyped(false)
      own('RISK')
      const next: RiskContext = { instrument, balanceMinor: nextBalanceMinor, weightBp }
      // §11's own rows, replayed against the new balance: the one he typed stays, the size moves.
      const rebased = applyEdit(draft, replayOf(draft, shownTexts.riskMoney), next)
      setDraft(rebased)
      setTexts(textsFor(rebased, instrument.price_scale, next))
    },
  }
}
