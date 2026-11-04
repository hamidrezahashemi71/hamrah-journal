import { LESSON_TRIGGERS, ROTATION, TRIGGER_LABELS, type LessonSlot, type LessonTrigger, type TipReason } from '../lessons/triggers.ts'

/**
 * **How each reason for a tip is treated — one table, read by `selectTip` and nothing else** (MENTOR-1B;
 * `HAMRAH_MENTOR_LIBRARY_SPEC.md` §4 with the owner's rulings of 2026-11-02 and 2026-11-03). Every difference between
 * two reasons is a value here, never a branch on the reason elsewhere (`no-reason-switch.test.ts`, rule 7's way): a new
 * reason is a row, and the engine is unchanged.
 */
export interface TipReasonRule {
  /** Where a tip of this reason is shown — the registry's slot; the rotation's own window for `ROTATION`. */
  readonly slot: LessonSlot
  /** «حداکثر نکته در روز» counts it, or never refuses it — the two stop moments (owner's ruling R5, 2026-11-03). */
  readonly cap: 'counted' | 'exempt'
  /**
   * How many of the day's tips it must leave for others: the rotation leaves the last one to a moment of the day, so a
   * morning of mentor's voice never spends the tip a loss would need (owner's ruling R7, 2026-11-03).
   */
  readonly leaves: 0 | 1
  /** The repeat gap kept, or waived where "repetition is the point" (spec rule 3). */
  readonly gap: 'kept' | 'waived'
  /**
   * STRENGTH lessons first when the trailing share is under target (spec rule 7), first always (a failure answered with
   * what he does when he does it right), or as the order falls — the Q1 stop rule, shown as written.
   */
  readonly strength: 'by-share' | 'always-first' | 'exempt'
  /** Once a broker day for a moment of the day; the rotation speaks several times. */
  readonly perDay: 'once' | 'many'
  /** A moment of the day is dropped, not queued, while a position is open; the mentor's rotation is not (override). */
  readonly whileOpen: 'dropped' | 'shown'
  /** The lessons tagged for it, or every active lesson (the rotation). */
  readonly candidates: 'tagged' | 'every-active'
  /** With no tagged lesson: the least recently shown pinned one (spec rule 5), or silence. */
  readonly fallback: 'pinned' | 'none'
  /** While a position is open, T10 leads, its gap one day (owner's ruling R6) — the rotation's one state-aware weight. */
  readonly whileOpenLead: 'open-trade-tip' | 'none'
}

const MOMENT: Omit<TipReasonRule, 'slot'> = {
  cap: 'counted', leaves: 0, gap: 'kept', strength: 'by-share', perDay: 'once', whileOpen: 'dropped', candidates: 'tagged', fallback: 'none',
  whileOpenLead: 'none',
}

/** What differs from an ordinary moment of the day, by trigger. */
const EXCEPTIONS: Partial<Record<LessonTrigger, Partial<TipReasonRule>>> = {
  MOOD_END_OF_DAY: { cap: 'exempt', gap: 'waived', strength: 'exempt' },
  SECOND_LOSS_TODAY: { cap: 'exempt', gap: 'waived', strength: 'always-first' },
  AFTER_LOSS: { strength: 'always-first' },
  PRE_SESSION: { fallback: 'pinned' },
}

export const TIP_REASON_RULES: Readonly<Record<TipReason, TipReasonRule>> = {
  ...(Object.fromEntries(LESSON_TRIGGERS.map(({ code, slot }) => [code, { ...MOMENT, slot, ...EXCEPTIONS[code] }])) as Record<LessonTrigger, TipReasonRule>),
  [ROTATION]: {
    slot: 'TOAST', cap: 'counted', leaves: 1, gap: 'kept', strength: 'by-share', perDay: 'many', whileOpen: 'shown', candidates: 'every-active',
    fallback: 'none', whileOpenLead: 'open-trade-tip',
  },
}

/**
 * **Each reason's words** — the registry's trigger names (§111, approved) and the rotation's (`FARSI_COPY_REVIEW.md`
 * §112, APPROVED 2026-11-03): the tip card's «چرا الان», the day review's block and `day.md` read this one table.
 */
export const TIP_REASON_LABELS: Readonly<Record<TipReason, { readonly fa: string; readonly en: string }>> = {
  ...TRIGGER_LABELS,
  [ROTATION]: { fa: 'نکتهٔ منتور', en: 'From the mentor' },
}
