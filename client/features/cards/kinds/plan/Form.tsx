import { localDay } from '../../../../../shared/time.ts'
import { useWords } from '../../../../app/locale/useWords.ts'
import { DayLimitNote } from '../../../journal/DayLimitNote.tsx'
import { OpenRiskAdvice } from '../../../open-plans/OpenRisk.tsx'
import { PlanBuildFields, priceNotesOf, SourceLabel } from '../../../plan-build/index.ts'
import { CancelBox } from '../../../plan-cancel/index.ts'
import { PlanGateRows, warningIdsOf, type GateRowsShown } from '../../../plan-executor/PlanGateRows.tsx'
import { usePlanGates, useSendsFromJournal, type PlanGatesRead } from '../../../plan-executor/usePlanGates.ts'
import { BodyField, TimeframeField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { RISK_WORDS } from '../../risk/locale/index.ts'
import { PositionFields } from '../../risk/PositionFields.tsx'
import { RiskGroup, RiskMoneyField, RiskPercentField, RiskRow, VolumeField } from '../../risk/RiskFields.tsx'
import { CeilingLine } from '../../risk/CeilingLine.tsx'
import { NoBalance, RiskDefaultNote } from '../../risk/RiskNotices.tsx'
import { BreakEvenFigure, RiskReadout } from '../../risk/RiskReadout.tsx'
import { FORM_LEVEL } from '../../validation.ts'
import type { CardFormProps, CardRowUiProps } from '../types.ts'
import { LiveEntry } from './LiveEntry.tsx'
import { FastPlan } from './fast/FastPlan.tsx'
import { BlockLotsLine, OutsideNotes } from './outside/OutsideLine.tsx'
import { AddTargetTwo, TargetTwoRow } from './parts/TargetTwo.tsx'
import { extraColumns } from './planExtras.ts'
import { PlanExtrasFields } from './PlanExtrasFields.tsx'
import { PlanRiskNote, PlanRrNote } from './PlanRuleNotes.tsx'
import { ReadyPlan } from './ready/ReadyPlan.tsx'
import { usePlanFormState, type PlanFormState } from './usePlanFormState.ts'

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
export function PlanForm(props: CardFormProps) {
  const { card, day, definition, exposure, focus, onCancel } = props
  const words = useWords(RISK_WORDS)
  const plan = usePlanFormState(props)
  const { errors, position, extras, built, box, namer, accountId } = plan
  // S1–S6 of the plan as it stands, live (PLAN-2 item 3, D-765) — read by the rows and the notes, never by the save (D-769).
  const { answer: gates } = usePlanGates(plan.gateDraft)

  return (
    <CardFormFrame
      {...plan.save}
      {...(errors[FORM_LEVEL] !== undefined ? { formError: errors[FORM_LEVEL] } : {})}
      onCancel={onCancel}
    >
      {card === undefined && <OutsideNotes seed={props.seed} expiryText={box.texts.expiry} />}{/* a pasted plan's source and its age (SCAN-2, R4) */}
      {/* "Notes" rather than `BodyField`'s default "Entry" — this form has a price field by that
          name, and the same label twice is an ambiguity a screen reader cannot resolve. */}
      <BodyField
        value={plan.body}
        onChange={plan.setBody}
        label={words.fields.notes}
        // The send dialog's «اصلاح» opens on the box its row is about (PLAN-2 item 2); otherwise, the notes.
        autoFocus={focus === undefined}
        {...(errors.body !== undefined ? { error: errors.body } : {})}
      />

      <PositionFields
        position={position} errors={errors} focus={focus} priceNotes={plan.oneR.notes(priceNotesOf(built.labels, namer), namer)}
        entryAside={<LiveEntry accountId={accountId} symbol={position.symbol} direction={position.direction} entryText={position.texts.entry} place={position.placeEntry} />}
        targetPress={<AddTargetTwo two={plan.two} />} underPrices={<TargetTwoRow two={plan.two} errors={errors} />}
      >
        <TimeframeField
          value={plan.timeframe}
          onChange={plan.setTimeframe}
          {...(errors.timeframe !== undefined ? { error: errors.timeframe } : {})}
        />
      </PositionFields>

      {/*
        The group that differs from a trade. Both risk boxes are always shown (§11) — the mode
        simply records which one he last typed, so reopening the card shows it the way it was
        entered — and the volume is what the two of them produce.
      */}
      {position.instruments.length > 0 && position.balanceKnown && <PlanRisk form={props} plan={plan} gates={gates} show="all" />}
      <CancelBox box={box} errors={errors} direction={position.direction} />
      <PlanExtrasFields cardId={card?.id} day={day} definition={definition} extras={extras} errors={errors} onChange={plan.setExtras} />
      <PlanBuildFields built={built} direction={position.direction} entryScaled={position.draft.entryScaled} stopScaled={position.draft.stopScaled} entryType={extraColumns(extras).entry_type} priceScale={position.instrument?.price_scale ?? null} />
      {/* Today's loss so far, before the next trade is planned (D-205) — on a new plan only, and only for today. */}
      {card === undefined && <DayLimitNote check={exposure?.todayLimit ?? null} day={day} today={localDay()} />}
      {position.instruments.length > 0 && !position.balanceKnown && <NoBalance />}
    </CardFormFrame>
  )
}

/**
 * **The risk-and-size block** — the percent, the amount, the lots, what they come to, what is already at stake, and the plan's
 * checks. One element for both layouts (FAST-PLAN-1, D-1214): the form shows every check row under it, the slides open it only
 * when a check fails and show those rows alone.
 */
function PlanRisk({ form, plan, gates, show }: {
  readonly form: CardFormProps
  readonly plan: PlanFormState
  readonly gates: PlanGatesRead['answer']
  readonly show: GateRowsShown
}) {
  const { card, balanceMinor, currency, exposure, focus } = form
  const { errors, position, checks, built, namer } = plan
  const words = useWords(RISK_WORDS)
  return (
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
      {plan.ceiling !== null && <CeilingLine read={plan.ceiling} riskMinor={position.derived?.riskActualMinor ?? null} currency={currency} />}
      <BlockLotsLine said={plan.blockLots} priceScale={position.instrument?.price_scale ?? null} />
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
        scenarios={plan.scenarios.members}
        instruments={position.instruments}
        balanceMinor={balanceMinor}
      />
      <PlanGateRows answer={gates} currency={currency} entryFar={built.entryFar} show={show} />
    </RiskGroup>
  )
}

/**
 * **The same plan, one slide at a time** — «پلن سریع» (FAST-PLAN-1, D-1213): a second layout over the one state above, never a second
 * form. What it needs of the executor — the checks, whether the account sends from the journal — is read here and handed down.
 */
export function PlanSlides(props: CardFormProps) {
  const plan = usePlanFormState(props)
  const { answer, settled } = usePlanGates(plan.gateDraft)
  const sends = useSendsFromJournal(plan.accountId)
  return (
    <FastPlan
      plan={plan} sends={sends} checks={{ settled, failing: warningIdsOf(answer, plan.built.entryFar) }}
      riskWith={(rows) => <PlanRisk form={props} plan={plan} gates={answer} show={{ only: rows }} />}
    />
  )
}

/** **The same plan on one row, saved with no form opened** (SCAN-2, D-1271) — a third layout over the one state, for a plan written outside the journal. */
export function PlanRow({ slots, ...props }: CardRowUiProps) {
  const plan = usePlanFormState(props)
  return <ReadyPlan plan={plan} sends={useSendsFromJournal(plan.accountId)} seed={props.seed} currency={props.currency} slots={slots} />
}
