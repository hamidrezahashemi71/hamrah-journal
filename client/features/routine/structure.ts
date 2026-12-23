import { callsFor, currentContext } from '../../../shared/day-context/alignment.ts'
import type { PrepCardView } from '../../../shared/prep/view.ts'
import type { DayContextsView, DayContextValue } from '../../../shared/schemas/day-context.ts'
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

/** What the structure step reads, all of the day's symbol (`dayStructureOf`). */
export interface DayStructure {
  /** The view's first symbol: the proposal's, else the 2026-10-28 rule's, else the first definition; null with none. */
  readonly symbol: string | null
  /** That symbol's prep card, if the indicator wrote one for it today, and the card's id (its levels are drawn by it). */
  readonly prep: PrepCardView | null
  readonly prepCardId: string | null
  /** That symbol's call in force (`callsFor`: its own, or one from before the symbols). */
  readonly called: DayContextValue | null
  /** SIG-A's 09:30 proposal, when it read that symbol's bars. */
  readonly proposal: ContextProposalRow | null
}

/**
 * **The routine's structure step is the day's symbol's** (DAY-SYMBOLS-1, D-1220). Pure. The day's symbol is the view's
 * first; the step shows that symbol's prep card, its call in force and its proposal, and writes that symbol's call. The
 * pick of the alphabetically first prep card (US500 before XAUUSD) is gone; the other symbols are set in the header.
 */
export function dayStructureOf(view: DayContextsView | null, prep: Readonly<Record<string, PrepCardView>> | undefined): DayStructure {
  const symbol = view?.symbols[0] ?? null
  const rows = view?.rows ?? []
  const proposal = view?.proposal ?? null
  const card = symbol === null ? undefined : Object.entries(prep ?? {}).find(([, each]) => each.symbol === symbol)
  return {
    symbol,
    prep: card?.[1] ?? null,
    prepCardId: card?.[0] ?? null,
    called: currentContext(symbol === null ? rows : callsFor(rows, symbol))?.context ?? null,
    proposal: proposal !== null && proposal.symbol === symbol ? proposal : null,
  }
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
