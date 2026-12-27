import { useState } from 'react'

import { definitionFor } from '../../../../../shared/instrument-definition.ts'
import type { Timeframe } from '../../../../../shared/schemas/primitives.ts'
import { alternativeShown } from '../../../../../shared/scenarios/standing.ts'
import { useWords } from '../../../../app/locale/useWords.ts'
import { useNamer, useNewPlanCeiling, useOneRTarget, usePlanBuildForm } from '../../../plan-build/index.ts'
import { useCancelBox } from '../../../plan-cancel/index.ts'
import { PLAY_WORDS } from '../../../plays/index.ts'
import { setScenario, useScenarios } from '../../../scenarios/index.ts'
import { useCardFormSupply } from '../../CardFormSupply.ts'
import { newRiskDefault } from '../../risk/defaultRisk.ts'
import { RISK_WORDS } from '../../risk/locale/index.ts'
import { usePositionForm } from '../../risk/PositionForm.tsx'
import { checksOf } from '../../risk/PositionNotes.tsx'
import { blankRiskError, positionErrors, positionPayload } from '../../risk/positionRules.ts'
import type { CardFormSaveProps } from '../../useCardFormSave.ts'
import { asTimeframe, fieldErrors } from '../../validation.ts'
import type { CardFormProps, CardPayload } from '../types.ts'
import { openedOnBlock } from './outside/blockLots.ts'
import { blockDraft } from './outside/outsideForm.ts'
import { inHisWords } from './outside/refusedCreate.ts'
import { useBlockLots } from './outside/useBlockLots.ts'
import { useExpiryMoved } from './outside/useExpiryMoved.ts'
import { useTargetTwo } from './parts/useTargetTwo.ts'
import { planDraftOf } from './planDraft.ts'
import { alternativeToSend, extraColumns, extrasDraft, extrasFromDraft, openingExtras, playMissing } from './planExtras.ts'

/**
 * **Everything the plan form knows, with no markup** (FAST-PLAN-1, D-1210) — moved out of `Form.tsx` whole, so the form and
 * the slides are two layouts over one state: the same prices, the same sizing, the same 1R target, the same payload and the
 * same draft. A rule of a plan is written here or below it, never in a layout.
 */
export function usePlanFormState({
  card,
  seed,
  day,
  definition,
  images,
  instruments,
  balanceMinor,
  thresholds,
  draftKey,
  onSubmit,
}: CardFormProps) {
  const [body, setBody] = useState(card?.body ?? seed?.body ?? '')
  // Nothing is recorded *as* a plan today, but a seed means the same thing on any form that has the
  // fields for it — honouring it here costs a line and keeps the two forms symmetrical (§10).
  const openingTimeframe = (card ?? seed)?.timeframe ?? null
  const [timeframe, setTimeframe] = useState<Timeframe | null>(openingTimeframe)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const words = useWords(RISK_WORDS)
  const playWords = useWords(PLAY_WORDS)

  const { accountId } = useCardFormSupply()
  // SIZE-CEIL-1 (D-1255): a new plan opens at the guard's ceiling; an edit keeps its own figures and reads none.
  const ceilingFor = useNewPlanCeiling(accountId)
  const ceilingOf = (symbol: string) => { const read = ceilingFor(symbol); return read.said ? read.ceiling : null }
  // A pasted block's lots, under R3, before the first render (SCAN-2, D-1267): any other seed opens as it is.
  const [opened] = useState(() => {
    const instrument = definitionFor(instruments, seed?.symbol ?? null)
    return openedOnBlock(seed, instrument, newRiskDefault(instrument, thresholds.riskPctMaxBp, ceilingOf, balanceMinor), balanceMinor)
  })
  const typed = usePositionForm({ card, seed: opened.seed, instruments, balanceMinor, accountRiskBp: thresholds.riskPctMaxBp, ceilingOf: card === undefined ? ceilingOf : undefined })
  const lots = useBlockLots(card === undefined ? seed : undefined, typed, useTargetTwo(typed, card ?? opened.parts, opened.oneTarget)) // the second target and the halves (PLAN-PARTS-2), and R3
  const { position, two } = lots
  const expiryMoved = useExpiryMoved(card === undefined ? seed : undefined)
  const ceiling = card !== undefined || position.symbol === null ? null : ceilingFor(position.symbol)
  // The setup and the scenario (PLAN-1, 0030). Captured once, like every opening value: the draft's fingerprint is
  // measured against it, and the account's groups re-read behind an open form must not move it.
  const scenarios = useScenarios()
  const [openingOfExtras] = useState(() => openingExtras(card, seed, scenarios.members, scenarios.suggested))
  const [extras, setExtras] = useState(openingOfExtras)
  // A plan is advice, before the fact (D-140). Read by the read-out below and by nothing that saves.
  const checks = checksOf(position, thresholds)
  // PLAN-3 (D-837, D-838): the grade, each figure's source, the entry-far row, and what «ساخت #plan» derived.
  const built = usePlanBuildForm({ card, seed, position, accountId, instruments })
  const oneR = useOneRTarget(position, card) // UX-8 A3: the target follows 1R until he types his own (D-978)
  const [builtBaseline] = useState(built.draftValues)
  const box = useCancelBox({ card, seed, scale: position.instrument?.price_scale ?? null, accountId, symbol: position.symbol, rules: built.rulesFor(extraColumns(extras).entry_type) }) // «لغو ساختاری» (PLAN-CANCEL-1A)
  const namer = useNamer()
  // What S1–S6 are asked about (PLAN-2 item 3, D-765): the rows and the notes read the answer, never the save (D-769).
  const gateDraft = planDraftOf({
    accountId, cardId: card?.id, day, symbol: position.symbol, direction: position.direction, draft: position.draft,
    setupId: extraColumns(extras).setup_id, parts: two.columns(),
  })

  /**
   * **What the form would refuse now, and the payload it would send** — it sets nothing, so the slides ask it of the one box on
   * screen (FAST-PLAN-1, D-1213) and the save below asks it of them all: one check, whichever layout asks.
   */
  function check(): { readonly errors: Record<string, string>; readonly payload: CardPayload | null } {
    /**
     * **A box with something unreadable in it refuses the save**, before anything is built.
     *
     * Text that is not a number parses to null, and a null column is perfectly valid — so without
     * this the card saves and the value he typed is gone with nothing to say so. `ResultForm` runs
     * the same guard over its two money boxes, and for the same reason.
     *
     * A plan also refuses an **empty** Risk % box, which would otherwise save as 0% (see
     * `blankRiskError`). Only this form renders that box, so only this form asks — and says it in the
     * page's language, from the rule's answer rather than its English sentence (D-163).
     */
    const blank = 'risk_pct_bp' in blankRiskError(position) ? { risk_pct_bp: words.fields.blankRisk } : {}
    // PLAY-1A (his Q4, D-992): a play, or «بدون پلی», is pressed before a plan is saved — never blank.
    const noPlay = playMissing(extras) ? { setup_id: playWords.required } : {}
    const unreadable = { ...positionErrors(position, words.refuse), ...blank, ...noPlay, ...built.linkErrors(extraColumns(extras).analysis_card_id), ...box.errors(position.draft.entryScaled, position.direction), ...two.errors(), ...expiryMoved(box.texts.expiry) }
    if (Object.keys(unreadable).length > 0) return { errors: unreadable, payload: null }

    const payload = { body, timeframe, ...positionPayload(position), ...extraColumns(extras), ...built.columns(extraColumns(extras).entry_type), ...box.columns(), ...two.columns(), target_rule: oneR.rule }
    const found = fieldErrors(definition.schema, payload)
    return { errors: found, payload: Object.keys(found).length === 0 ? { ...payload, ...built.createOnly() } : null }
  }

  function buildPayload(): CardPayload | null {
    const checked = check()
    setErrors(checked.errors)
    return checked.payload
  }

  /** What `useCardFormSave` is handed, by either layout: the card, its draft and what its save does after the row exists. */
  const save: CardFormSaveProps = {
    card,
    day,
    definition,
    ...(images !== undefined ? { images } : {}),
    buildPayload,
    /*
     * **The alternative is told after the card exists** — it is not a column: joining a group may write the other
     * plan too (`scenario-group.ts`). It rides the same step the screenshots do, so a refusal keeps the dialog open
     * with everything on screen, and the retry is an update of the card already written (UX rule 4).
     */
    onSubmit: (input, attachImages) => onSubmit(input, async (cardId, revision) => {
      await attachImages(cardId, revision)
      const alternative = alternativeToSend(extras, alternativeShown(scenarios.members, card?.id))
      if (alternative !== undefined) await setScenario(cardId, alternative)
    }).catch((cause: unknown) => { throw inHisWords(cause) }), // a plan file's two refusals (SCAN-2, D-1271)
    draftKey,
    draftValues: { body, timeframe: timeframe ?? '', ...position.draftValues, ...extrasDraft(extras), ...built.draftValues, ...oneR.draftValues, ...box.draftValues, ...two.draftValues, ...lots.draftValues, ...blockDraft(seed?.outside) },
    baselineValues: {
      body: card?.body ?? seed?.body ?? '',
      timeframe: openingTimeframe ?? '',
      ...position.baselineValues,
      ...extrasDraft(openingOfExtras),
      ...builtBaseline, ...oneR.baselineValues, ...box.baselineValues, ...two.baselineValues, ...lots.baselineValues, ...blockDraft(seed?.outside),
    },
    onRestoreDraft: (values) => {
      setBody(values.body ?? '')
      setTimeframe(asTimeframe(values.timeframe))
      position.restoreFromDraft(values)
      setExtras(extrasFromDraft(values))
      built.restore(values); oneR.restore(values); box.restore(values); two.restore(values); lots.restore(values)
    },
  }

  return { body, setBody, timeframe, setTimeframe, extras, setExtras, errors, check, position, ceiling, scenarios, checks, accountId, built, oneR, box, two, blockLots: lots.said, namer, gateDraft, save }
}

export type PlanFormState = ReturnType<typeof usePlanFormState>
