import { useState } from 'react'

import type { Card } from '../../../../../../shared/schemas/card.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { RISK_WORDS } from '../../../risk/locale/index.ts'
import type { PositionForm } from '../../../risk/PositionForm.tsx'
import { PLAN_PARTS_WORDS } from './locale/index.ts'
import { CLOSED, columnsOf, draftOf, fromDraft, isOpen, openedOn, openingState, problemsOf, shownOf, type PartsColumns, type PartsProblem, type PlanNow } from './targetTwo.ts'

export interface TargetTwo {
  readonly open: boolean
  /** The press waits for the first target: a second one is beyond it. */
  readonly offered: boolean
  readonly scale: number | null
  readonly texts: ReturnType<typeof shownOf>
  /** Where the caret goes after his press; null when the form merely opened. */
  readonly pressed: 'add' | 'remove' | null
  readonly add: () => void
  readonly remove: () => void
  readonly setTarget2: (text: string) => void
  readonly setPart1: (text: string) => void
  readonly draftValues: Record<string, string>
  readonly baselineValues: Record<string, string>
  readonly restore: (values: Readonly<Record<string, string>>) => void
  readonly columns: () => PartsColumns
  readonly errors: () => Record<string, string>
}

/** **The second target's state on the plan form** (PLAN-PARTS-2, D-1236) — `targetTwo.ts` over the position beside it. */
export function useTargetTwo(position: PositionForm, card: Card | undefined): TargetTwo {
  const words = useWords(PLAN_PARTS_WORDS).refuse
  const risk = useWords(RISK_WORDS).refuse
  const [first] = useState(() => openingState(card))
  const [state, setState] = useState(first)
  const [pressed, setPressed] = useState<TargetTwo['pressed']>(null)
  const now: PlanNow = {
    symbol: position.symbol, direction: position.direction, scale: position.instrument?.price_scale ?? null, lotStep: position.instrument?.lot_step ?? null,
    targetScaled: position.draft.targetScaled, totalLots: position.draft.volumeLotsHundredths,
  }
  const open = isOpen(state, now)

  const say = (column: string, problem: PartsProblem): string => {
    if (problem.key === 'notBeyond') return words.notBeyond[problem.side]
    if (problem.key !== 'unreadable') return words[problem.key]
    if (column === 'part1_lots_hundredths') return risk.volume(problem.text) ?? words.emptyHalf
    return (now.scale === null ? null : risk.price(problem.text, now.scale)) ?? risk.awaitingScale
  }

  return {
    open, pressed, scale: now.scale,
    offered: !open && now.scale !== null && now.symbol !== null && now.targetScaled !== null,
    texts: shownOf(state, card, now),
    add: () => { setState(openedOn(now.symbol)); setPressed('add') },
    remove: () => { setState(CLOSED); setPressed('remove') },
    setTarget2: (target2) => { setState((was) => ({ ...was, target2 })) },
    setPart1: (part1) => { setState((was) => ({ ...was, part1 })) },
    draftValues: draftOf(state),
    baselineValues: draftOf(first),
    restore: (values) => { setState(fromDraft(values, first)) },
    columns: () => columnsOf(state, card, now),
    errors: () => Object.fromEntries(Object.entries(problemsOf(state, card, now)).map(([column, problem]) => [column, say(column, problem)])),
  }
}
