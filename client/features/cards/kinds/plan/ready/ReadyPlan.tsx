import { useId, useState } from 'react'

import { requestSend } from '../../../../../app/sendRequest.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { Button, useToast } from '../../../../../design/index.ts'
import { localDay, nowIsoWithOffset } from '../../../../../../shared/time.ts'
import { CancelBoxLine } from '../../../../plan-cancel/index.ts'
import { CeilingLine } from '../../../risk/CeilingLine.tsx'
import { formatLots, formatPct } from '../../../risk/format.ts'
import { RISK_WORDS } from '../../../risk/locale/index.ts'
import { positionPayload } from '../../../risk/positionRules.ts'
import type { RowSlots } from '../../rowSlots.ts'
import { useCardFormSave } from '../../../useCardFormSave.ts'
import type { CardSeed } from '../../types.ts'
import { FAST_PLAN_WORDS } from '../fast/locale/index.ts'
import { expiryPassed } from '../outside/outsideForm.ts'
import { BlockLotsLine, OutsideLine } from '../outside/OutsideLine.tsx'
import { useNow } from '../outside/useNow.ts'
import { PlanPrices } from '../prices/PlanPrices.tsx'
import type { PlanFormState } from '../usePlanFormState.ts'
import { READY_WORDS } from './locale/index.ts'
import styles from './ReadyPlan.module.css'
import { shutBy } from './shutBy.ts'

/**
 * **A plan written outside the journal, whole on one row** (SCAN-2, D-1271; the plan's §3B.4) — its figures as the form would open
 * with them, under R3 and the ceiling, and one press: «ذخیره و ارسال…». **The press saves the plan and asks for its send dialog;
 * nothing is sent until he confirms there** (R2). Where the account does not send from the journal it saves alone.
 *
 * The press is shut, with its reason on the row, while no new plan may be made, where the ceiling says «پلن تازه نه», once its
 * expiry has passed, and for whatever the form itself would refuse. **Never for its age** (R4): an old read warns.
 */
export function ReadyPlan({ plan, sends, seed, currency, slots }: {
  readonly plan: PlanFormState
  readonly sends: boolean
  readonly seed: CardSeed | undefined
  readonly currency: string
  readonly slots: RowSlots
}) {
  const words = useWords(READY_WORDS)
  const fast = useWords(FAST_PLAN_WORDS)
  const { fields, readout } = useWords(RISK_WORDS)
  const id = useId()
  const say = useToast()
  const now = useNow()
  const { position, two, ceiling, blockLots } = plan
  const save = useCardFormSave({
    ...plan.save,
    onSubmit: async (input, attachImages) => {
      const made: { id: string | null } = { id: null }
      // The row may have stood for an hour: the plan is of the moment he pressed.
      const pressed = new Date()
      const kept = await plan.save.onSubmit({ ...input, day: localDay(pressed), occurred_at: nowIsoWithOffset(pressed) }, async (cardId, revision) => {
        made.id = cardId
        await attachImages(cardId, revision)
      })
      if (sends && made.id !== null) requestSend(made.id, () => { say({ key: 'ready-plan-send', tone: 'info', text: fast.notOpened }) })
      return kept
    },
  })
  const scale = position.instrument?.price_scale ?? null
  const lots = position.draft.volumeLotsHundredths
  // The two columns the save writes, from what it writes them with: the row says no figure of its own.
  const { grade } = plan.built
  const { risk_pct_bp: riskBp = null } = positionPayload(position)
  const { target2_price_scaled: second = null, part1_lots_hundredths: first = null } = two.columns()
  /** Its minute passed between two looks at the clock: found by the press itself, which then saves nothing. */
  const [late, setLate] = useState(false)
  const shut = shutBy({
    birth: slots.shut ?? save.birth.line ?? null, paused: slots.shut !== null || save.birth.shut, noPlan: ceiling?.said === true && ceiling.ceiling.state === 'NO_PLAN',
    expired: late || expiryPassed(seed, plan.box.texts.expiry, now) ? words.expired : null, errors: Object.values(plan.check().errors),
  })
  return (
    <article className={styles.ready} aria-labelledby={`${id}-title`} data-ready-plan>
      <p className={styles.head}>
        <span id={`${id}-title`} className={styles.title}>{slots.title}</span>
        <span><bdi dir="ltr">{position.symbol}</bdi> {position.direction === 'SHORT' ? fields.short : fields.long}{lots !== null && <> · <bdi dir="ltr" data-ready-lots>{first === null ? formatLots(lots) : `${formatLots(first)} + ${formatLots(lots - first)}`}</bdi></>}</span>
      </p>
      <PlanPrices
        card={{ symbol: position.symbol, entry_price_scaled: position.draft.entryScaled, stop_price_scaled: position.draft.stopScaled, target_price_scaled: position.draft.targetScaled, target2_price_scaled: second }}
        instruments={position.instruments}
      />
      <p className={styles.facts}>{slots.facts}</p>
      {(grade !== null || riskBp !== null) && (
        <p className={styles.facts} data-ready-figures>
          {grade !== null && <span data-ready-grade={grade}>{plan.namer.words.grade.line(grade)}</span>}
          {grade !== null && riskBp !== null && ' · '}
          {riskBp !== null && <span>{readout.risk} <bdi dir="ltr" data-ready-risk>{formatPct(riskBp)}</bdi></span>}
        </p>
      )}
      <CancelBoxLine box={plan.box} direction={position.direction} />
      {plan.body !== '' && <p className={styles.notes} dir="auto" data-ready-notes>{plan.body}</p>}
      <BlockLotsLine said={blockLots} priceScale={scale} />
      {ceiling !== null && <div id={`${id}-ceiling`}><CeilingLine read={ceiling} riskMinor={position.derived?.riskActualMinor ?? null} currency={currency} /></div>}
      <OutsideLine outside={seed?.outside} now={now} />
      {shut.lines.length > 0 && <div id={`${id}-why`} className={styles.why} role="status" data-ready-why>{shut.lines.map((line) => <p key={line} dir="auto">{line}</p>)}</div>}
      <div className={styles.presses}>
        <Button
          variant="primary" size="sm" data-ready-save aria-disabled={shut.is || save.saving}
          aria-describedby={[shut.byCeiling ? `${id}-ceiling` : '', shut.lines.length > 0 ? `${id}-why` : ''].filter((one) => one !== '').join(' ') || undefined}
          onClick={() => {
            if (shut.is) return
            if (expiryPassed(seed, plan.box.texts.expiry, Date.now())) setLate(true)
            else void save.submit()
          }}
        >
          {sends ? words.saveAndSend : words.save}
        </Button>
        {slots.presses}
      </div>
    </article>
  )
}
