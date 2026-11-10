import type { PrepCardView } from '../../../shared/prep/view.ts'
import type { DayContextValue } from '../../../shared/schemas/day-context.ts'
import type { Strength } from '../../../shared/schemas/day-routine.ts'
import type { ContextProposalRow } from '../../../shared/schemas/signal.ts'
import { moveText, ratioText } from '../../../shared/sp2l/context-text.ts'
import type { Words } from '../../app/locale/words.ts'
import type prepEn from '../prep/locale/en.ts'
import { recordLine, sideLine } from '../prep/panel.ts'
import type { StructureSub } from './flow.ts'
import type en from './locale/en.ts'
import type { Choice } from './RoutineSteps.tsx'

/**
 * **Step 1 — the day's structure, read before it is asked** (SMB7-C, S1; the owner's ruling R1). Pure. With a prep card
 * the flow shows what the card holds — SIG-A's row of record, whose trend its plans follow, and the trend to confirm —
 * and asks only «تأیید» / «تغییر». Without one (no file today, «نامعلوم», the indicator absent) it shows SIG-A's proposal
 * when there is one and asks the three calls: S1's fallback slides. On a trend day it then asks the strength, with the
 * move × ATR beside it — his eye's read (MARKET_PREP §1), never computed.
 */
export interface StructureFacts {
  readonly prep: PrepCardView | null
  readonly called: DayContextValue | null
  readonly proposal: ContextProposalRow | null
  readonly proposed: DayContextValue | null
  readonly strength: Strength | null
}

export interface StructureScreen {
  readonly lines: readonly string[]
  readonly choices: readonly Choice[]
}

/** The trend to confirm: the prep card's (which already prefers his call, then SIG-A's), else his call, else SIG-A's. */
export function proposedOf(prep: PrepCardView | null, called: DayContextValue | null, proposal: ContextProposalRow | null): DayContextValue | null {
  if (prep !== null) return prep.trend.trend
  if (called !== null) return called
  return proposal === null || proposal.label === 'UNKNOWN' ? null : proposal.label
}

function readingLines(facts: StructureFacts, words: Words<typeof en>, prepWords: Words<typeof prepEn>): string[] {
  const { prep, proposal, called, proposed } = facts
  const label = proposal === null || proposal.label === 'UNKNOWN' ? null : proposal.label
  const ratio = proposal?.ratio_bp ?? null
  const move = proposal?.move_atr_hundredths ?? null
  const sigA = prep !== null ? [recordLine(prep, prepWords), sideLine(prep, prepWords)]
    : label !== null && ratio !== null && move !== null ? [words.structure.proposal(words.structure.labels[label], ratioText(ratio), moveText(move))] : []
  return [
    ...(prep === null ? [words.structure.noReading] : []),
    ...sigA,
    ...(called === null ? [] : [words.structure.called(words.structure.labels[called])]),
    ...(proposed === null ? [] : [words.structure.reading(words.structure.labels[proposed])]),
  ]
}

const moveOf = (facts: StructureFacts): number | null => facts.prep?.move_atr_hundredths ?? facts.proposal?.move_atr_hundredths ?? null

export function structureScreen(sub: StructureSub, facts: StructureFacts, words: Words<typeof en>, prepWords: Words<typeof prepEn>): StructureScreen {
  const s = words.structure
  if (sub === 'STRENGTH') {
    const move = moveOf(facts)
    return {
      lines: [s.strengthAsk, ...(move === null ? [] : [s.strengthMove(moveText(move))])],
      choices: [{ n: 1, label: s.strength.STRONG, pressed: facts.strength === 'STRONG' }, { n: 2, label: s.strength.WEAK, pressed: facts.strength === 'WEAK' }],
    }
  }
  const lines = readingLines(facts, words, prepWords)
  if (sub === 'READ') return { lines, choices: [{ n: 1, label: s.confirm }, { n: 2, label: s.change }] }
  return {
    lines,
    choices: [{ n: 1, label: s.labels.UP, pressed: facts.called === 'UP' }, { n: 2, label: s.labels.DOWN, pressed: facts.called === 'DOWN' }, { n: 3, label: s.labels.RANGE, pressed: facts.called === 'RANGE' }],
  }
}
