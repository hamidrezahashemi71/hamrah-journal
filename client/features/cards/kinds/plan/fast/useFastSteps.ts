import { useEffect, useEffectEvent, useState } from 'react'

import { requestSend } from '../../../../../app/sendRequest.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { useToast } from '../../../../../design/index.ts'
import { RISK_WORDS } from '../../../risk/locale/index.ts'
import { useCardFormSave } from '../../../useCardFormSave.ts'
import type { PlanFormState } from '../usePlanFormState.ts'
import { FAST_PLAN_WORDS } from './locale/index.ts'
import { FIRST, keptRows, lastPressOpen, refusedOf, resumeAt, SIDE_PICKED, stepFast, type FastEvent } from './slides.ts'

/** The plan's live checks, as `Form.tsx` reads them of the executor (D-1214): the rows that fail, and whether the answer is of the plan on screen. */
export interface PlanChecks {
  readonly settled: boolean
  readonly failing: readonly string[]
}

const NOTHING_SAID: Readonly<Record<string, string>> = {}

/**
 * **What «پلن سریع» knows beyond the plan form's own state** (FAST-PLAN-1, D-1213): the slide he is on, whether he pressed a side, and
 * the one save — `useCardFormSave`, the main form's, with the form's payload and draft handed to it untouched. What a step does
 * is `slides.ts`; what an answer is refused for is the form's own check. No markup here, and no rule of a plan.
 *
 * **The last press asks for the send dialog and sends nothing** (D-1214, E-1): once the plan is saved — its scenario told, its
 * dialog closed — it asks core to open the dialog for that card (`app/sendRequest.ts`); the card's own button opens it, and
 * «ارسال» in it stays his. Where the account does not send from the journal, the press saves and no more.
 */
export function useFastSteps(plan: PlanFormState, sends: boolean, checks: PlanChecks) {
  const risk = useWords(RISK_WORDS)
  const fast = useWords(FAST_PLAN_WORDS)
  const [state, setState] = useState(FIRST)
  const [sidePicked, setSidePicked] = useState(false)
  const [answered, setAnswered] = useState<{ readonly count: number; readonly type: 'forward' | 'pasted' }>({ count: 0, type: 'forward' })
  const say = useToast()

  const save = useCardFormSave({
    ...plan.save,
    draftValues: { ...plan.save.draftValues, [SIDE_PICKED]: sidePicked ? '1' : '' },
    baselineValues: { ...plan.save.baselineValues, [SIDE_PICKED]: '' },
    onRestoreDraft: (values) => {
      plan.save.onRestoreDraft(values)
      setSidePicked(values[SIDE_PICKED] === '1')
      step({ type: 'resume', at: resumeAt(values) })
    },
    onSubmit: async (input, attachImages) => {
      const made: { id: string | null } = { id: null }
      const kept = await plan.save.onSubmit(input, async (cardId, revision) => {
        made.id = cardId
        await attachImages(cardId, revision)
      })
      if (sends && made.id !== null) requestSend(made.id, () => { say({ key: 'fast-plan-send', tone: 'info', text: fast.notOpened }) })
      return kept
    },
  })

  // Each slide's answer, judged by the form's own check (`plan.check`) — its sentence where it has one, else what is missing.
  const { draft, symbol } = plan.position
  const found = plan.check().errors
  const refused = refusedOf({ ...draft, symbol, sidePicked }, found, { ...risk.liveEntry, ...fast })
  const filled = plan.box.columns().invalidation_level_scaled !== null

  function step(event: FastEvent): void {
    const next = stepFast(state, event, refused, filled)
    setState(next.state)
    if (next.save) void save.submit()
  }

  // A tile pressed or a price pasted is a forward step — taken on the next render, once the form has read the answer.
  const onAnswered = useEffectEvent(() => { step({ type: answered.type }) })
  useEffect(() => { if (answered.count > 0) onAnswered() }, [answered.count])
  const answer = (type: 'forward' | 'pasted'): void => { setAnswered(({ count }) => ({ count: count + 1, type })) }

  // The target is in: the plan's checks are waited for — the answer about THIS plan, never the one before the last figure.
  const onJudged = useEffectEvent(() => { step({ type: 'judged', failing: checks.failing }) })
  useEffect(() => { if (state.judging && checks.settled) onJudged() }, [state.judging, checks.settled])

  // A row that fails while he corrects another joins them, and keeps its place once fixed.
  const rows = state.at === 'risk' && checks.settled ? keptRows(state.rows, checks.failing) : state.rows
  if (rows !== state.rows) setState({ ...state, rows })

  return {
    state, rows, save, sidePicked, step,
    /** Why this slide was not left, once a step was refused; undefined otherwise. */
    said: state.said === state.at ? (refused[state.at] ?? undefined) : undefined,
    /** The same by column, for a slide of more than one box; none until a step was refused. */
    refusals: state.said === state.at ? found : NOTHING_SAID,
    /** The last press is open. */
    open: lastPressOpen(state.at, draft) && !state.judging,
    /** The last slide, empty: there is nothing to go on to but the last press. */
    ended: state.at === 'invalidation' && !filled && refused.invalidation === null,
    /** A price was pasted into this slide's box. */
    onPasted: (): void => { answer('pasted') },
    onSymbol: (symbol: string): void => { plan.position.setSymbol(symbol); answer('forward') },
    onSide: (side: 'LONG' | 'SHORT'): void => { plan.position.setDirection(side); setSidePicked(true); answer('forward') },
    onExpiry: (expiry: string): void => { plan.box.set({ expiry }); answer('forward') },
  }
}
