import { useEffect, useEffectEvent, useState } from 'react'

import { useWords } from '../../../../../app/locale/useWords.ts'
import { RISK_WORDS } from '../../../risk/locale/index.ts'
import { useCardFormSave } from '../../../useCardFormSave.ts'
import type { PlanFormState } from '../usePlanFormState.ts'
import { FAST_PLAN_WORDS } from './locale/index.ts'
import { FIRST, lastPressOpen, refusedOf, resumeAt, SIDE_PICKED, stepFast, type FastEvent } from './slides.ts'

/**
 * **What «پلن سریع» knows beyond the plan form's own state** (FAST-PLAN-1, D-1213): the slide he is on, whether he pressed a side, and
 * the one save — `useCardFormSave`, the main form's, with the form's payload and draft handed to it untouched. What a step does
 * is `slides.ts`; what an answer is refused for is the form's own check. No markup here, and no rule of a plan.
 */
export function useFastSteps(plan: PlanFormState) {
  const risk = useWords(RISK_WORDS)
  const fast = useWords(FAST_PLAN_WORDS)
  const [state, setState] = useState(FIRST)
  const [sidePicked, setSidePicked] = useState(false)
  const [answered, setAnswered] = useState(0)

  const save = useCardFormSave({
    ...plan.save,
    draftValues: { ...plan.save.draftValues, [SIDE_PICKED]: sidePicked ? '1' : '' },
    baselineValues: { ...plan.save.baselineValues, [SIDE_PICKED]: '' },
    onRestoreDraft: (values) => {
      plan.save.onRestoreDraft(values)
      setSidePicked(values[SIDE_PICKED] === '1')
      step({ type: 'resume', at: resumeAt(values) })
    },
  })

  // Each slide's answer, judged by the form's own check (`plan.check`) — its sentence where it has one, else what is missing.
  const { draft, symbol } = plan.position
  const refused = refusedOf({ ...draft, symbol, sidePicked }, plan.check().errors, { ...risk.liveEntry, ...fast })

  function step(event: FastEvent): void {
    const next = stepFast(state, event, refused)
    setState(next.state)
    if (next.save) void save.submit()
  }

  // A tile pressed or a price pasted is a forward step — taken on the next render, once the form has read the answer.
  const onAnswered = useEffectEvent(() => { step({ type: 'forward' }) })
  useEffect(() => { if (answered > 0) onAnswered() }, [answered])
  const answer = (): void => { setAnswered((n) => n + 1) }

  return {
    state, save, sidePicked, step,
    /** Why this slide was not left, once a step was refused; undefined otherwise. */
    said: state.said === state.at ? (refused[state.at] ?? undefined) : undefined,
    /** The last press is open. */
    open: lastPressOpen(state.at, draft),
    /** A price was pasted into this slide's box. */
    onPasted: answer,
    onSymbol: (symbol: string): void => { plan.position.setSymbol(symbol); answer() },
    onSide: (side: 'LONG' | 'SHORT'): void => { plan.position.setDirection(side); setSidePicked(true); answer() },
  }
}
