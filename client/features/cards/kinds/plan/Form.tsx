import { useState } from 'react'

import type { Timeframe } from '../../../../../shared/schemas/primitives.ts'
import { localDay } from '../../../../../shared/time.ts'
import { useWords } from '../../../../app/locale/useWords.ts'
import { DayLimitNote } from '../../../journal/DayLimitNote.tsx'
import { OpenRiskAdvice } from '../../../open-plans/OpenRisk.tsx'
import { BodyField, TimeframeField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { RISK_WORDS } from '../../risk/locale/index.ts'
import { PositionFields } from '../../risk/PositionFields.tsx'
import { usePositionForm } from '../../risk/PositionForm.tsx'
import { checksOf, RiskPlanNote, RrPlanNote } from '../../risk/PositionNotes.tsx'
import { blankRiskError, positionErrors, positionPayload } from '../../risk/positionRules.ts'
import {
  RiskGroup,
  RiskMoneyField,
  RiskPercentField,
  RiskRow,
  VolumeField,
} from '../../risk/RiskFields.tsx'
import { NoBalance } from '../../risk/RiskNotices.tsx'
import { BreakEvenFigure, RiskReadout } from '../../risk/RiskReadout.tsx'
import { asTimeframe, FORM_LEVEL, fieldErrors } from '../../validation.ts'
import type { CardFormProps, CardPayload } from '../types.ts'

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
  onSubmit,
  onCancel,
}: CardFormProps) {
  const [body, setBody] = useState(card?.body ?? '')
  // Nothing is recorded *as* a plan today, but a seed means the same thing on any form that has the
  // fields for it — honouring it here costs a line and keeps the two forms symmetrical (§10).
  const openingTimeframe = (card ?? seed)?.timeframe ?? null
  const [timeframe, setTimeframe] = useState<Timeframe | null>(openingTimeframe)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const words = useWords(RISK_WORDS)

  const position = usePositionForm({ card, seed, instruments, balanceMinor })
  // A plan is advice, before the fact (D-140). Read by the read-out below and by nothing that saves.
  const checks = checksOf(position, thresholds)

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
    const unreadable = { ...positionErrors(position, words.refuse), ...blank }
    if (Object.keys(unreadable).length > 0) {
      setErrors(unreadable)
      return null
    }

    const payload = { body, timeframe, ...positionPayload(position) }
    const found = fieldErrors(definition.schema, payload)
    setErrors(found)
    return Object.keys(found).length === 0 ? payload : null
  }

  return (
    <CardFormFrame
      card={card}
      day={day}
      definition={definition}
      {...(images !== undefined ? { images } : {})}
      {...(errors[FORM_LEVEL] !== undefined ? { formError: errors[FORM_LEVEL] } : {})}
      buildPayload={buildPayload}
      onSubmit={onSubmit}
      onCancel={onCancel}
      draftKey={draftKey}
      draftValues={{ body, timeframe: timeframe ?? '', ...position.draftValues }}
      baselineValues={{
        body: card?.body ?? '',
        timeframe: openingTimeframe ?? '',
        ...position.baselineValues,
      }}
      onRestoreDraft={(values) => {
        setBody(values.body ?? '')
        setTimeframe(asTimeframe(values.timeframe))
        position.restoreFromDraft(values)
      }}
    >
      {/* "Notes" rather than `BodyField`'s default "Entry" — this form has a price field by that
          name, and the same label twice is an ambiguity a screen reader cannot resolve. */}
      <BodyField
        value={body}
        onChange={setBody}
        label={words.fields.notes}
        autoFocus
        {...(errors.body !== undefined ? { error: errors.body } : {})}
      />

      <PositionFields position={position} errors={errors}>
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
              onChange={(text) => { position.setText('volume', text) }}
              hint={words.hints.computed}
              {...(errors.volume_lots_hundredths !== undefined
                ? { error: errors.volume_lots_hundredths }
                : {})}
            />
          </RiskRow>
          <RiskReadout
            derived={position.derived}
            lots={position.draft.volumeLotsHundredths}
            currency={currency}
            riskNote={<RiskPlanNote checks={checks} />}
            rrNote={<RrPlanNote checks={checks} priceScale={position.instrument?.price_scale ?? null} />}
            breakEven={<BreakEvenFigure derived={position.derived} />}
          />
          {/* What is already at stake, said while this plan can still change (14, D-204). Read by nothing that saves. */}
          <OpenRiskAdvice
            editingId={card?.id}
            thisRiskMinor={position.derived?.riskActualMinor ?? null}
            openPlans={exposure?.openPlans ?? null}
            instruments={position.instruments}
            balanceMinor={balanceMinor}
          />
        </RiskGroup>
      )}
      {/* Today's loss so far, before the next trade is planned (D-205) — on a new plan only, and only for today. */}
      {card === undefined && <DayLimitNote check={exposure?.todayLimit ?? null} day={day} today={localDay()} />}
      {position.instruments.length > 0 && !position.balanceKnown && <NoBalance />}
    </CardFormFrame>
  )
}
