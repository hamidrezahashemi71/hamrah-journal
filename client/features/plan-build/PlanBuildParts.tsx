import type { ReactNode } from 'react'

import type { FigureSource, FigureSources } from '../../../shared/plan-build/sources.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { EntryType } from '../../../shared/schemas/entry-type.ts'
import { GRADES, type Grade } from '../../../shared/schemas/grade.ts'
import type { PlanSources } from '../../../shared/schemas/plan-sources.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { ChipGroup } from '../../design/index.ts'
import { AI_CHAT_WORDS } from '../ai-chat/locale/index.ts'
import { PLAN_BUILD_WORDS } from './locale/index.ts'
import styles from './PlanBuild.module.css'
import { rulesLines, sourceText, type Namer } from './sourceText.ts'
import type { PlanBuildForm } from './usePlanBuildForm.ts'

/** The words a label is written in: §100's, the morning card's names for the levels, and the prep's two (§115). */
export function useNamer(): Namer {
  const words = useWords(PLAN_BUILD_WORDS)
  return { words, zone: { ...useWords(AI_CHAT_WORDS).morning.sources, ...words.prepLevel } }
}

/**
 * **Where a figure came from**, under its box (P2): «از سقف دیروز», «لبهٔ ناحیه + ATR×1.00 (BLSH)», «پنل» — or «دستی»
 * in the caution ink once he typed over it (P3). Nothing for an empty box, or a figure no derivation gave. Text only —
 * nothing focusable, so Tab still runs entry → stop → target → size (S3); what ATR is, Settings → «قواعد پلن» says.
 */
export function SourceLabel({ source, namer }: { source: FigureSource | null; namer: Namer }) {
  if (source === null) return null
  return (
    <span className={source.from === 'MANUAL' ? styles.manual : styles.source} dir="auto" data-source={source.from}>
      {sourceText(source, namer)}
    </span>
  )
}

/**
 * **«درجهٔ پلن»** (D-837): A, B or C — the rule's until he picks, said beside it; Claude's one-sentence proposal on the
 * line under it, never applied. A row of three chips: one press per decision (S2).
 */
export function GradeField({ grade, source, proposal, onChange }: {
  grade: Grade | null
  source: FigureSource | null
  proposal: PlanSources['proposal']
  onChange: (grade: Grade | null) => void
}) {
  const namer = useNamer()
  const words = namer.words.grade
  return (
    <div className={styles.grade} data-plan-grade={grade ?? ''}>
      <ChipGroup name="grade" label={words.label} chips={GRADES.map((value) => ({ value, label: value }))} value={grade} onChange={onChange} />
      <SourceLabel source={source} namer={namer} />
      {proposal !== null && <span className={styles.source} dir="auto" data-grade-proposal={proposal.grade}>{words.proposal(proposal.grade, proposal.why)}</span>}
    </div>
  )
}

type RuleColumns = Parameters<typeof rulesLines>[0]

/**
 * **«قواعد اجرا»** — the if-then rules a built plan was written with, read-only, on the plan form, the plan card and the
 * send dialog (D-838). SIG-A evaluates them; here they are only said. Nothing for a plan with none.
 */
export function ExecutionRulesBlock({ card, priceScale }: { card: RuleColumns & Partial<Pick<Card, 'id'>>; priceScale: number | null }) {
  const words = useWords(PLAN_BUILD_WORDS)
  const lines = rulesLines(card, priceScale, words)
  if (lines.length === 0) return null
  return (
    <section className={styles.rules} aria-label={words.rules.title} data-exec-rules>
      <span className={styles.rulesTitle}>{words.rules.title}</span>
      {lines.map((line) => <p key={line} className={styles.rule} dir="auto">{line}</p>)}
    </section>
  )
}

/** The three labels under the prices — `PositionFields`' `priceNotes` — or none on a plan nothing derived. */
export function priceNotesOf(labels: FigureSources | null, namer: Namer): { entry: ReactNode; stop: ReactNode; target: ReactNode } | undefined {
  if (labels === null || (labels.entry === null && labels.stop === null && labels.target === null)) return undefined
  return {
    entry: <SourceLabel source={labels.entry} namer={namer} />,
    stop: <SourceLabel source={labels.stop} namer={namer} />,
    target: <SourceLabel source={labels.target} namer={namer} />,
  }
}

/** The form's PLAN-3 rows under the plan's extras: the grade, and «قواعد اجرا» as the plan will be written. */
export function PlanBuildFields({ built, direction, entryScaled, stopScaled, entryType, priceScale }: {
  built: PlanBuildForm
  direction: Card['direction']
  entryScaled: number | null
  stopScaled: number | null
  entryType: EntryType | null
  priceScale: number | null
}) {
  const rules = built.rulesFor(entryType)
  return (
    <>
      <GradeField grade={built.grade} source={built.labels?.grade ?? null} proposal={built.sources?.proposal ?? null} onChange={(grade) => { built.chooseGrade(grade) }} />
      {/* The invalidation is the «لغو ساختاری» box's to show and edit on the form (PLAN-CANCEL-1A): said once, there. */}
      {rules !== null && <ExecutionRulesBlock card={{ ...rules, invalidation_kind: null, invalidation_level_scaled: null, direction, entry_price_scaled: entryScaled, stop_price_scaled: stopScaled }} priceScale={priceScale} />}
    </>
  )
}
