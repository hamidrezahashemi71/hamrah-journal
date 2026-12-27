import { useEffect, useRef, useState } from 'react'

import { familyOf } from '../../../shared/plan-build/derive.ts'
import { entryFarOf, type EntryFar } from '../../../shared/plan-build/entry-far.ts'
import { rulesOf } from '../../../shared/plan-build/rules.ts'
import { sourcesOf, type FigureSources } from '../../../shared/plan-build/sources.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { CardOutsideInput } from '../../../shared/schemas/card-outside.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { EntryType } from '../../../shared/schemas/entry-type.ts'
import type { Grade, RuleGrade } from '../../../shared/schemas/grade.ts'
import type { PlanRules } from '../../../shared/schemas/plan-rules.ts'
import type { GuardSettings } from '../../../shared/schemas/guard-settings.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { PlanSourcesSchema, type PlanSources } from '../../../shared/schemas/plan-sources.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import type { PositionForm } from '../cards/risk/PositionForm.tsx'
import { useWeightInputs } from '../day-context/useWeightInputs.ts'
import { readGuardSettings } from '../live-guard/api.ts'
import { readBuildInputs } from './api.ts'
import { panelSize, ruleNow, sizingInputsOf } from './buildSeed.ts'
import { answerFor, askedNow } from './gradeLots.ts'
import { PLAN_BUILD_WORDS } from './locale/index.ts'
import { prepLinkRefused } from './prepLink.ts'

/**
 * **A plan form's PLAN-3 half** (D-837, D-838): the grade, each figure's source, «ورود دور از سطح پلن», and what the
 * save adds. Pure reads of the form's own state — the labels are compared, never stored as flags (`sourcesOf`).
 *
 * - **The grade** opens as the stored one on an edit, the built one from «ساخت #plan», and on a plan he types the
 *   rule's for its symbol's structure and the news as the sizing panel reads them — until he picks one himself.
 * - **His grade moves the lots** while they are still the panel's (one source, D-837): the panel is asked again at the
 *   new grade's weight. Lots he typed are his and stay; the panel's never pass the ceiling of a new plan (D-1256).
 * - **The derivation and the rules are written once**, on the create: an entry type that makes the plan SP2L writes
 *   SP2L's rules; the stop stays as built and its label says by which type.
 */
type Position = Pick<PositionForm, 'draft' | 'symbol' | 'direction' | 'setText' | 'toCeiling'>

export interface PlanBuildForm {
  readonly grade: Grade | null
  readonly rule: RuleGrade | null
  readonly sources: PlanSources | null
  readonly labels: FigureSources | null
  readonly entryFar: EntryFar | null
  chooseGrade(grade: Grade | null): void
  /** The rules «قواعد اجرا» shows: an edit's stored ones, a new built plan's for its entry type, none on a typed plan. */
  rulesFor(entryType: EntryType | null): PlanRules | null
  /** The columns the save adds: the grade always; on a built plan's create, its derivation and rules. */
  columns(entryType: EntryType | null): Partial<Card>
  /** «از تحلیل» moved off a prep level's own card before the first save: refused here, in his language (N3). */
  linkErrors(analysisCardId: string | null): Record<string, string>
  /** What a create alone sends, after the kind's check, being no column: the shadow signal it was made from (UX-11 item 29, D-1052), or what its block said of itself (SCAN-2, D-1262). */
  createOnly(): { readonly signal_id?: string; readonly outside?: CardOutsideInput }
  readonly draftValues: Record<string, string>
  restore(values: Record<string, string | undefined>): void
}

const GRADE_TEXT = (grade: Grade | null): string => grade ?? ''
const asGrade = (text: string | undefined): Grade | null => (text === 'A' || text === 'B' || text === 'C' ? text : null)

/** A seed's own keys that are no column, each only when the seed has it. */
export function createOnlyOf(seed: CardSeed | undefined): ReturnType<PlanBuildForm['createOnly']> {
  return { ...(seed?.signal_id === undefined ? {} : { signal_id: seed.signal_id }), ...(seed?.outside === undefined ? {} : { outside: seed.outside }) }
}

export function usePlanBuildForm({ card, seed, position, accountId, instruments }: {
  card: Card | undefined
  seed: CardSeed | undefined
  position: Position
  accountId: string
  instruments: readonly Instrument[]
}): PlanBuildForm {
  const opening = card ?? seed
  const words = useWords(PLAN_BUILD_WORDS)
  const [sources, setSources] = useState<PlanSources | null>(opening?.plan_sources ?? null)
  const [chosen, setChosen] = useState<Grade | null | undefined>(card !== undefined || sources !== null ? (opening?.grade ?? null) : undefined)
  // A typed new plan reads what the panel grades by — the day's context and the guard's news window; an edit reads nothing.
  const typedNew = card === undefined && sources === null
  const weights = useWeightInputs(typedNew ? accountId : undefined, 'read')
  const settings = useResource<GuardSettings | null>((signal) => (sources === null ? Promise.resolve(null) : readGuardSettings(accountId, signal)), [accountId, sources === null ? 'typed' : 'built'])

  const { symbol, direction } = position
  const live = weights.state === 'ready' && symbol !== '' && symbol !== null && direction !== null
    ? ruleNow(weights, { symbol, direction }).grade
    : null
  // The derivation is this plan's only while it is on the side and the symbol it was built for (`data-integrity-reviewer`):
  // turned over, it is said nowhere and sent nowhere — the plan is then his, as one he typed.
  const built = sources !== null && sources.direction === direction && sources.symbol === symbol ? sources : null
  const rule = built?.grade ?? live
  // His pick, else the rule's — a chip pressed off goes back to the rule, never to "no grade" (one source, D-837).
  const grade = chosen ?? rule?.rule ?? null
  const { draft } = position
  const figures = { entry_price_scaled: draft.entryScaled, stop_price_scaled: draft.stopScaled, target_price_scaled: draft.targetScaled, volume_lots_hundredths: draft.volumeLotsHundredths, grade }
  const labels = built === null ? null : sourcesOf(figures, built)
  const gradeLabels = labels ?? (grade !== null && rule !== null ? { grade: grade === rule.rule ? { from: 'RULE' as const, reason: rule.reason } : { from: 'MANUAL' as const } } : null)

  function rulesFor(entryType: EntryType | null): PlanRules | null {
    if (built === null) return null
    if (card !== undefined) return card
    const family = entryType === 'SP2L_E1' || entryType === 'SP2L_E2' ? familyOf(entryType, 'UNSET') : built.family
    return rulesOf(family, built.structure_scaled, seed?.exit_by_minute ?? null)
  }

  // The form as last drawn: what an answer that took a moment is held against, and written through (`answerFor`).
  const latest = useRef({ position, grade: chosen ?? null })
  useEffect(() => { latest.current = { position, grade: chosen ?? null } })

  function chooseGrade(next: Grade | null): void {
    setChosen(next)
    const derivedLots = sources?.lots_hundredths ?? null
    if (built === null || sources === null || card !== undefined || derivedLots === null || draft.volumeLotsHundredths !== derivedLots) return
    const asked = askedNow({ position, grade: next })
    if (asked === null) return
    void answerFor(asked, readBuildInputs(accountId), () => askedNow(latest.current)).then((inputs) => {
      if (inputs === null) return // the form moved on: the answer is of a plan no longer on screen
      const { lots, overCeiling } = panelSize(sizingInputsOf({ ...inputs, instruments }, seed?.trigger_required === 1), asked)
      if (overCeiling) {
        // This grade's lots pass the ceiling of a new plan: the ceiling's take their place, and no source is claimed (D-1256).
        // A page that reads no ceiling itself has none to stand at: the lots stay, never lifted to its own default.
        if (latest.current.position.toCeiling()) setSources({ ...sources, lots_hundredths: null })
        return
      }
      if (lots === null) return
      setSources({ ...sources, lots_hundredths: lots })
      latest.current.position.setText('volume', formatScaled(lots, 100))
    }).catch(() => { /* the panel could not be read: the lots stay as they were, and their label says so */ })
  }

  return {
    grade, rule, sources: built,
    labels: labels === null ? (gradeLabels === null ? null : { entry: null, stop: null, target: null, lots: null, ...gradeLabels }) : labels,
    entryFar: settings.data === null ? null : entryFarOf(draft.entryScaled, built, settings.data.entry_far_atr_hundredths),
    chooseGrade,
    rulesFor,
    columns(entryType) {
      const rules = rulesFor(entryType)
      // A prep level's plan needs its trigger (UX-8 A2): asked for at its create, once — the server checks the prep card it names.
      const prep = card === undefined && seed?.trigger_required === 1 ? { trigger_required: 1 as const } : {}
      return card !== undefined || built === null || rules === null ? { grade, ...prep } : { grade, plan_sources: built, ...rules, ...prep }
    },
    linkErrors: (analysisCardId) => (prepLinkRefused(seed, card !== undefined, analysisCardId) ? { analysis_card_id: words.prepLink } : {}),
    createOnly: () => (card === undefined ? createOnlyOf(seed) : {}),
    // His choice only: the rule's grade arrives after the form opens, and a figure the app filled is no edit of his.
    draftValues: { grade: chosen === undefined ? '' : GRADE_TEXT(chosen), planSources: sources === null ? '' : JSON.stringify(sources) },
    restore(values) {
      if (values.grade !== undefined && values.grade !== '') setChosen(asGrade(values.grade))
      if (values.planSources === undefined || values.planSources === '') return
      try {
        const parsed = PlanSourcesSchema.safeParse(JSON.parse(values.planSources))
        if (parsed.success) setSources(parsed.data)
      } catch {
        // A draft hand-edited out of shape: the plan restores as typed, with no derivation behind it.
      }
    },
  }
}
