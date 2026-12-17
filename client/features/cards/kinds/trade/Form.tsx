import { useState } from 'react'

import type { Timeframe } from '../../../../../shared/schemas/primitives.ts'
import { hasOwnExitPlan } from '../../../../../shared/setups/index.ts'
import { useWords } from '../../../../app/locale/useWords.ts'
import { BodyField, TimeframeField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { RISK_WORDS } from '../../risk/locale/index.ts'
import { PositionFields } from '../../risk/PositionFields.tsx'
import { usePositionForm } from '../../risk/PositionForm.tsx'
import { checksOf, RiskTradeNote, RrTradeNote } from '../../risk/PositionNotes.tsx'
import { positionErrors, positionPayload, riskOfTheSizeSent } from '../../risk/positionRules.ts'
import { RiskGroup, RiskPair, VolumeField } from '../../risk/RiskFields.tsx'
import { NoBalance } from '../../risk/RiskNotices.tsx'
import { RiskReadout } from '../../risk/RiskReadout.tsx'
import { asTimeframe, FORM_LEVEL, fieldErrors } from '../../validation.ts'
import { BrokerFactsReadout } from '../../broker-facts/BrokerFacts.tsx'
import { PlanLinkField } from '../../../plan-link/PlanLink.tsx'
import type { CardFormProps, CardPayload } from '../types.ts'
import { OutcomeLine } from './outcome/OutcomeLine.tsx'
import { PyramidFields } from './pyramid/PyramidFields.tsx'
import { PYRAMID_WORDS } from './pyramid/locale/index.ts'
import { pyramidColumns } from './pyramid/pyramidChoice.ts'
import { useSettingsLists } from '../../../settings/lists.ts'
import { ReviewFields } from './review/ReviewFields.tsx'
import { openingReview, reviewColumns, reviewDraft, reviewFromDraft } from './review/reviewState.ts'

/**
 * The entry itself — what was taken and why, never what it earned.
 *
 * ## Part 5: on a trade, the arrow points the other way
 *
 * > **`#trade` — give it four facts, get the risk you actually ran.**
 *
 * A trade is what happened. Entry is the fill, stop is what was actually set, **volume is what was
 * actually sent** — four facts, not four choices, so there is nothing here for the app to size.
 * What is worth computing is the risk and R:R he *actually took*, so that later it can be set
 * beside what he intended.
 *
 * That is why this form renders a **volume box** where `PlanForm` renders a risk-percent box, and
 * reads the risk off the strip instead. Part 4 §18 requires the difference to live in *which fields
 * the parent renders* rather than in a flag inside the fields — so there is no `mode` prop below,
 * and everything the two forms genuinely share is one import.
 *
 * Editing the volume writes `risk_pct_bp` (D-083): the stored field is the risk he asked for, and
 * on a trade what he "asked for" is whatever the size he really sent came to.
 */
export function TradeForm({
  card,
  seed,
  day,
  definition,
  images,
  instruments,
  balanceMinor,
  currency,
  thresholds,
  draftKey,
  onSubmit,
  onCancel,
}: CardFormProps) {
  const [body, setBody] = useState(card?.body ?? '')
  // The timeframe a recorded trade opens with is its plan's — a starting point, like its numbers.
  const openingTimeframe = (card ?? seed)?.timeframe ?? null
  const [timeframe, setTimeframe] = useState<Timeframe | null>(openingTimeframe)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const words = useWords(RISK_WORDS)
  // The pyramid this trade is a leg of (5L-B2): the sync's proposal, or what a recorded trade's seed carries — his to correct.
  const openingPyramid = { pyramid: (card ?? seed)?.pyramid_id ?? '', leg: String((card ?? seed)?.leg_index ?? '') }
  const [pyramid, setPyramid] = useState(openingPyramid)
  const pyramidWords = useWords(PYRAMID_WORDS)
  // How it was taken (session 6): his setup, its checklist, the plan answer, his mistakes — advisory, never needed for a save.
  // A trade recorded from a plan opens with the setup the plan named (0030): the seed carries it, and it is his to change.
  const openingOfReview = openingReview(card ?? (seed?.setup_id === undefined ? undefined : { setup_id: seed.setup_id }))
  const [review, setReview] = useState(openingOfReview)
  const { setups } = useSettingsLists()

  const position = usePositionForm({ card, seed, instruments, balanceMinor, accountRiskBp: thresholds.riskPctMaxBp })
  // A trade is a fact, so the rules leave a mark rather than advice (D-140). Nothing that saves reads it.
  const checks = checksOf(position, thresholds)

  function buildPayload(): CardPayload | null {
    /**
     * **A box with something unreadable in it refuses the save**, before anything is built.
     *
     * Text that is not a number parses to null, and a null column is perfectly valid — so without
     * this the card saves and the value he typed is gone with nothing to say so. `ResultForm` runs
     * the same guard over its two money boxes, and for the same reason.
     */
    const unreadable = positionErrors(position, words.refuse)
    if (Object.keys(unreadable).length > 0) {
      setErrors(unreadable)
      return null
    }

    // A leg box that does not hold a leg number refuses the save too, at its own box.
    const legs = pyramidColumns(pyramid.pyramid, pyramid.leg)
    if (legs === null) {
      setErrors({ leg_index: pyramidWords.legError })
      return null
    }

    // No volume, no risk: a trade's percentage is what the size it sent came to (D-083), and the
    // draft's 1.00% seed is not that. See `riskOfTheSizeSent`.
    const payload = { body, timeframe, ...riskOfTheSizeSent(positionPayload(position)), ...legs, ...reviewColumns(review, setups) }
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
      // The kind's own fields, for the draft — raw strings as typed (D-065), so `4394.12` comes
      // back as `4394.12` rather than as the integer it parses to.
      draftKey={draftKey}
      draftValues={{ body, timeframe: timeframe ?? '', ...position.draftValues, ...pyramid, ...reviewDraft(review) }}
      baselineValues={{
        body: card?.body ?? '',
        timeframe: openingTimeframe ?? '',
        ...position.baselineValues,
        ...openingPyramid,
        ...reviewDraft(openingOfReview),
      }}
      onRestoreDraft={(values) => {
        setBody(values.body ?? '')
        setTimeframe(asTimeframe(values.timeframe))
        position.restoreFromDraft(values)
        setPyramid({ pyramid: values.pyramid ?? '', leg: values.leg ?? '' })
        setReview(reviewFromDraft(values))
      }}
    >
      {/*
        **"Notes", not `BodyField`'s default "Entry".** This form now has a price field called
        Entry, and two controls with the same label on one form is an ambiguity for a screen
        reader and a genuine misread for everyone else — on the card where "entry" already means
        something specific and numeric.
      */}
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
        The one group that differs from a plan. The volume is a **fact he types**, and the risk it
        came to is read off the strip rather than typed at all — which is the whole of Part 5,
        expressed as composition rather than as a branch.
      */}
      {position.instruments.length > 0 && position.balanceKnown && (
        <RiskGroup legend={words.groups.trade}>
          <RiskPair>
            <VolumeField
              label={words.fields.volumeLots}
              value={position.texts.volume}
              onChange={(text) => { position.setText('volume', text) }}
              hint={words.hints.sent}
              {...(errors.volume_lots_hundredths !== undefined
                ? { error: errors.volume_lots_hundredths }
                : {})}
            />
          </RiskPair>
          <RiskReadout
            derived={position.derived}
            lots={position.draft.volumeLotsHundredths}
            currency={currency}
            riskNote={<RiskTradeNote checks={checks} />}
            // A setup that fixes its own exits (SP2L): the same fact, as information and not a mark (D-418, session 6).
            rrNote={<RrTradeNote checks={checks} tone={hasOwnExitPlan(setups, reviewColumns(review, setups).setup_id) ? 'information' : 'mark'} />}
          />
        </RiskGroup>
      )}
      {position.instruments.length > 0 && !position.balanceKnown && <NoBalance />}
      <PyramidFields
        card={card}
        symbol={position.symbol}
        direction={position.direction}
        pyramid={pyramid.pyramid}
        leg={pyramid.leg}
        onChange={(chosen, leg) => { setPyramid({ pyramid: chosen, leg }) }}
        {...(errors.leg_index !== undefined ? { legError: errors.leg_index } : {})}
      />
      <ReviewFields card={card} pyramid={pyramid.pyramid} review={review} onChange={setReview} />
      {/* The plan it came from: set once, by its own button — never part of this form's save (5L-B-fix). */}
      <PlanLinkField
        card={card}
        // The link gave an untagged trade its plan's setup (D-536): show it, so this form's save keeps it. One he chose stays.
        onLinkedCard={(linked) => { setReview((current) => (current.setup === '' && linked.setup_id !== null ? { ...current, setup: linked.setup_id } : current)) }}
      />
      {/* The broker's commission, swap and stamp, when a deal supplied them — shown, never a box (23A). */}
      <BrokerFactsReadout facts={card ?? seed} currency={currency} />
      {/* How the trade ended, read-only — the card's own line (UX-2). A card not yet written has no outcome. */}
      {card !== undefined && <OutcomeLine card={card} instruments={instruments} currency={currency} />}
    </CardFormFrame>
  )
}
