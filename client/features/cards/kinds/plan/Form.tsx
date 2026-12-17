import { useState } from 'react'

import type { Timeframe } from '../../../../../shared/schemas/primitives.ts'
import { localDay } from '../../../../../shared/time.ts'
import { useWords } from '../../../../app/locale/useWords.ts'
import { DayLimitNote } from '../../../journal/DayLimitNote.tsx'
import { OpenRiskAdvice } from '../../../open-plans/OpenRisk.tsx'
import { setScenario } from '../../../scenarios/api.ts'
import { useScenarios } from '../../../scenarios/scenarios.ts'
import { alternativeShown } from '../../../../../shared/scenarios/standing.ts'
import { BodyField, TimeframeField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { RISK_WORDS } from '../../risk/locale/index.ts'
import { PositionFields } from '../../risk/PositionFields.tsx'
import { usePositionForm } from '../../risk/PositionForm.tsx'
import { checksOf } from '../../risk/PositionNotes.tsx'
import { blankRiskError, positionErrors, positionPayload } from '../../risk/positionRules.ts'
import { RiskGroup, RiskMoneyField, RiskPercentField, RiskRow, VolumeField } from '../../risk/RiskFields.tsx'
import { NoBalance, RiskDefaultNote } from '../../risk/RiskNotices.tsx'
import { BreakEvenFigure, RiskReadout } from '../../risk/RiskReadout.tsx'
import { asTimeframe, FORM_LEVEL, fieldErrors } from '../../validation.ts'
import type { CardFormProps, CardPayload } from '../types.ts'
import { PlanGateRows } from '../../../plan-executor/PlanGateRows.tsx'
import { usePlanGates } from '../../../plan-executor/usePlanGates.ts'
import { useCardFormSupply } from '../../CardFormSupply.ts'
import { planDraftOf } from './planDraft.ts'
import { alternativeToSend, extraColumns, extrasDraft, extrasFromDraft, openingExtras, playMissing } from './planExtras.ts'
import { PLAY_WORDS } from '../../../plays/locale/index.ts'
import { LiveEntry } from './LiveEntry.tsx'
import { PlanExtrasFields } from './PlanExtrasFields.tsx'
import { PlanRiskNote, PlanRrNote } from './PlanRuleNotes.tsx'
import { PlanBuildFields, priceNotesOf, SourceLabel, useNamer } from '../../../plan-build/PlanBuildParts.tsx'
import { usePlanBuildForm } from '../../../plan-build/usePlanBuildForm.ts'
import { useOneRTarget } from '../../../plan-build/useOneRTarget.tsx'
import { CancelBox, useCancelBox } from '../../../plan-cancel/index.ts'

/**
 * The commitment: what he intends to do, written before he does it.
 *
 * ## Part 5: on a plan, the app supplies the size
 *
 * > **`#plan` — give it three prices and a percentage, get a size.**
 *
 * He knows the three prices; he reads them off the chart. What he does not know is how big to go,
 * and that is precisely what the calculator answers. **Typing the volume by hand on a plan gives up
 * the feature's only job** and hands back the 71× risk spread the whole design exists to close
 * (Part 1 §1).
 *
 * So this form renders a **risk-percent box** where `TradeForm` renders a volume box, and the
 * volume beside it is seeded from it. Part 4 §18 requires that difference to be *which fields the
 * parent renders* rather than a flag inside a shared one — so the components below are the same
 * ones the trade form uses, listed differently, and neither knows the other exists.
 *
 * **The seeded volume is a default, never a constraint** (§21). Editing it takes manual control of
 * size and writes back the percentage that size really risks (D-083): the app proposes, the human
 * decides — the same advisory rule the warnings will follow.
 */
export function PlanForm({
  card,
  seed,
  day,
  definition,
  images,
  instruments,
  balanceMinor,
  currency,
  thresholds,
  exposure,
  draftKey,
  focus,
  onSubmit,
  onCancel,
}: CardFormProps) {
  const [body, setBody] = useState(card?.body ?? seed?.body ?? '')
  // Nothing is recorded *as* a plan today, but a seed means the same thing on any form that has the
  // fields for it — honouring it here costs a line and keeps the two forms symmetrical (§10).
  const openingTimeframe = (card ?? seed)?.timeframe ?? null
  const [timeframe, setTimeframe] = useState<Timeframe | null>(openingTimeframe)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const words = useWords(RISK_WORDS)
  const playWords = useWords(PLAY_WORDS)

  const position = usePositionForm({ card, seed, instruments, balanceMinor, accountRiskBp: thresholds.riskPctMaxBp })
  // The setup and the scenario (PLAN-1, 0030). Captured once, like every opening value: the draft's fingerprint is
  // measured against it, and the account's groups re-read behind an open form must not move it.
  const scenarios = useScenarios()
  const [openingOfExtras] = useState(() => openingExtras(card, seed, scenarios.members, scenarios.suggested))
  const [extras, setExtras] = useState(openingOfExtras)
  // A plan is advice, before the fact (D-140). Read by the read-out below and by nothing that saves.
  const checks = checksOf(position, thresholds)
  // S1–S6 of the plan as it stands, live (PLAN-2 item 3, D-765) — read by the rows and the notes, never by the save (D-769).
  const { accountId } = useCardFormSupply()
  // PLAN-3 (D-837, D-838): the grade, each figure's source, the entry-far row, and what «ساخت #plan» derived.
  const built = usePlanBuildForm({ card, seed, position, accountId, instruments })
  const oneR = useOneRTarget(position, card) // UX-8 A3: the target follows 1R until he types his own (D-978)
  const [builtBaseline] = useState(built.draftValues)
  const box = useCancelBox({ card, scale: position.instrument?.price_scale ?? null, accountId, symbol: position.symbol, rules: built.rulesFor(extraColumns(extras).entry_type) }) // «لغو ساختاری» (PLAN-CANCEL-1A)
  const namer = useNamer()
  const gates = usePlanGates(planDraftOf({
    accountId, cardId: card?.id, day, symbol: position.symbol, direction: position.direction, draft: position.draft,
    setupId: extraColumns(extras).setup_id,
  }))

  function buildPayload(): CardPayload | null {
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
    const unreadable = { ...positionErrors(position, words.refuse), ...blank, ...noPlay, ...built.linkErrors(extraColumns(extras).analysis_card_id), ...box.errors(position.draft.entryScaled, position.direction) }
    if (Object.keys(unreadable).length > 0) {
      setErrors(unreadable)
      return null
    }

    const payload = { body, timeframe, ...positionPayload(position), ...extraColumns(extras), ...built.columns(extraColumns(extras).entry_type), ...box.columns(), target_rule: oneR.rule }
    const found = fieldErrors(definition.schema, payload)
    setErrors(found)
    return Object.keys(found).length === 0 ? { ...payload, ...built.createOnly() } : null
  }
  return (
    <CardFormFrame
      card={card}
      day={day}
      definition={definition}
      {...(images !== undefined ? { images } : {})}
      {...(errors[FORM_LEVEL] !== undefined ? { formError: errors[FORM_LEVEL] } : {})}
      buildPayload={buildPayload}
      /*
       * **The alternative is told after the card exists** — it is not a column: joining a group may write the other
       * plan too (`scenario-group.ts`). It rides the same step the screenshots do, so a refusal keeps the dialog open
       * with everything on screen, and the retry is an update of the card already written (UX rule 4).
       */
      onSubmit={(input, attachImages) => onSubmit(input, async (cardId, revision) => {
        await attachImages(cardId, revision)
        const alternative = alternativeToSend(extras, alternativeShown(scenarios.members, card?.id))
        if (alternative !== undefined) await setScenario(cardId, alternative)
      })}
      onCancel={onCancel}
      draftKey={draftKey}
      draftValues={{ body, timeframe: timeframe ?? '', ...position.draftValues, ...extrasDraft(extras), ...built.draftValues, ...oneR.draftValues, ...box.draftValues }}
      baselineValues={{
        body: card?.body ?? seed?.body ?? '',
        timeframe: openingTimeframe ?? '',
        ...position.baselineValues,
        ...extrasDraft(openingOfExtras),
        ...builtBaseline, ...oneR.baselineValues, ...box.baselineValues,
      }}
      onRestoreDraft={(values) => {
        setBody(values.body ?? '')
        setTimeframe(asTimeframe(values.timeframe))
        position.restoreFromDraft(values)
        setExtras(extrasFromDraft(values))
        built.restore(values); oneR.restore(values); box.restore(values)
      }}
    >
      {/* "Notes" rather than `BodyField`'s default "Entry" — this form has a price field by that
          name, and the same label twice is an ambiguity a screen reader cannot resolve. */}
      <BodyField
        value={body}
        onChange={setBody}
        label={words.fields.notes}
        // The send dialog's «اصلاح» opens on the box its row is about (PLAN-2 item 2); otherwise, the notes.
        autoFocus={focus === undefined}
        {...(errors.body !== undefined ? { error: errors.body } : {})}
      />

      <PositionFields
        position={position} errors={errors} focus={focus} priceNotes={oneR.notes(priceNotesOf(built.labels, namer), namer)}
        entryAside={<LiveEntry accountId={accountId} symbol={position.symbol} direction={position.direction} entryText={position.texts.entry} place={position.placeEntry} />}
      >
        <TimeframeField
          value={timeframe}
          onChange={setTimeframe}
          {...(errors.timeframe !== undefined ? { error: errors.timeframe } : {})}
        />
      </PositionFields>

      {/*
        The group that differs from a trade. Both risk boxes are always shown (§11) — the mode
        simply records which one he last typed, so reopening the card shows it the way it was
        entered — and the volume is what the two of them produce.
      */}
      {position.instruments.length > 0 && position.balanceKnown && (
        <RiskGroup legend={words.groups.plan}>
          <RiskRow>
            <RiskPercentField
              value={position.texts.riskPct}
              autoFocus={focus === 'risk'}
              onChange={(text) => { position.setText('riskPct', text) }}
              hint={words.hints.ofBalance}
              {...(errors.risk_pct_bp !== undefined ? { error: errors.risk_pct_bp } : {})}
            />
            <RiskMoneyField
              value={position.texts.riskMoney}
              onChange={(text) => { position.setText('riskMoney', text) }}
              onBlur={position.settleRiskMoney}
              hint={words.hints.inMoney}
            />
            <VolumeField
              label={words.fields.volumeLots}
              value={position.texts.volume}
              autoFocus={focus === 'volume'}
              onChange={(text) => { position.setText('volume', text) }}
              hint={words.hints.computed}
              {...(errors.volume_lots_hundredths !== undefined
                ? { error: errors.volume_lots_hundredths }
                : {})}
            />
          </RiskRow>
          <SourceLabel source={built.labels?.lots ?? null} namer={namer} /><RiskDefaultNote shown={position.riskFromSymbol} />
          <RiskReadout
            derived={position.derived}
            lots={position.draft.volumeLotsHundredths}
            currency={currency}
            // The rows decide; these keep the number that fixes a ✖ (owner's ruling, D-770).
            riskNote={<PlanRiskNote answer={gates} checks={checks} />}
            rrNote={<PlanRrNote answer={gates} checks={checks} priceScale={position.instrument?.price_scale ?? null} entryScaled={position.draft.entryScaled} stopScaled={position.draft.stopScaled} targetScaled={position.draft.targetScaled} />}
            breakEven={<BreakEvenFigure derived={position.derived} />}
          />
          {/* What is already at stake, said while this plan can still change (14, D-204). Read by nothing that saves. */}
          <OpenRiskAdvice
            editingId={card?.id}
            thisRiskMinor={position.derived?.riskActualMinor ?? null}
            openPlans={exposure?.openPlans ?? null}
            scenarios={scenarios.members}
            instruments={position.instruments}
            balanceMinor={balanceMinor}
          />
          <PlanGateRows answer={gates} currency={currency} entryFar={built.entryFar} />
        </RiskGroup>
      )}
      <CancelBox box={box} errors={errors} direction={position.direction} />
      <PlanExtrasFields cardId={card?.id} day={day} definition={definition} extras={extras} errors={errors} onChange={setExtras} />
      <PlanBuildFields built={built} direction={position.direction} entryScaled={position.draft.entryScaled} stopScaled={position.draft.stopScaled} entryType={extraColumns(extras).entry_type} priceScale={position.instrument?.price_scale ?? null} />
      {/* Today's loss so far, before the next trade is planned (D-205) — on a new plan only, and only for today. */}
      {card === undefined && <DayLimitNote check={exposure?.todayLimit ?? null} day={day} today={localDay()} />}
      {position.instruments.length > 0 && !position.balanceKnown && <NoBalance />}
    </CardFormFrame>
  )
}
