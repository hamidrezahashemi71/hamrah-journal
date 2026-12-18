import type { ReactNode } from 'react'

import { useWords } from '../../../../../app/locale/useWords.ts'
import { useSettingsLists } from '../../../../settings/index.ts'
import { playChoices, PLAY_WORDS } from '../../../../plays/index.ts'
import { RISK_WORDS } from '../../../risk/locale/index.ts'
import { PriceField } from '../../../risk/RiskFields.tsx'
import { NoInstruments } from '../../../risk/RiskNotices.tsx'
import { LiveEntry } from '../LiveEntry.tsx'
import { extraColumns } from '../planExtras.ts'
import type { PlanFormState } from '../usePlanFormState.ts'
import styles from './FastPlan.module.css'
import type { AskedSlide as Asked } from './slides.ts'
import { Tiles } from './Tiles.tsx'

/**
 * **What one slide asks** (FAST-PLAN-1, D-1213): the plan form's own setters and boxes, one question of them at a time. Nothing
 * of a plan is decided here — the price's scale, the 1R target that fills itself, the play a new plan opens on are the form's.
 */
export function AskedSlide({ at, plan, sidePicked, error, onSymbol, onSide, onChanged }: {
  readonly at: Asked
  readonly plan: PlanFormState
  /** Whether he has pressed a side: the form's draft always holds one, so an unpressed one is drawn as none. */
  readonly sidePicked: boolean
  /** Why this slide was not left, in words. */
  readonly error: string | undefined
  readonly onSymbol: (symbol: string) => void
  readonly onSide: (side: 'LONG' | 'SHORT') => void
  /** He changed an answer without leaving its slide. */
  readonly onChanged: () => void
}) {
  const words = useWords(RISK_WORDS)
  const plays = useWords(PLAY_WORDS)
  const { setups } = useSettingsLists()
  const { position, extras } = plan

  if (at === 'symbol') {
    if (position.instruments.length === 0) return <NoInstruments />
    return <Tiles name="symbol" label={words.fields.symbol} value={position.symbol} asks error={error} onChoose={onSymbol}
      tiles={position.instruments.map((one) => ({ value: one.symbol, label: one.symbol, dir: 'ltr' as const }))} />
  }
  if (at === 'side') {
    const play = extraColumns(extras).setup_id
    return (
      <>
        <Tiles name="play" label={plays.label} value={play} onChoose={(setup) => { plan.setExtras({ ...extras, setup }); onChanged() }}
          tiles={playChoices(setups, play).map((one) => ({ value: one.value, label: one.title }))} />
        <Tiles name="side" label={words.fields.direction} value={sidePicked ? position.direction : null} asks error={error}
          onChoose={(side) => { onSide(side === 'SHORT' ? 'SHORT' : 'LONG') }}
          tiles={[{ value: 'LONG', label: words.fields.long }, { value: 'SHORT', label: words.fields.short }]} />
      </>
    )
  }
  return <PriceSlide at={at} plan={plan} label={words.position[at]} error={error} />
}

/** One of the three prices, in the form's own box, with what the form says beside it — the live price, where a figure came from. */
function PriceSlide({ at, plan, label, error }: { readonly at: 'entry' | 'stop' | 'target'; readonly plan: PlanFormState; readonly label: string; readonly error: string | undefined }): ReactNode {
  const { position } = plan
  return (
    <>
      <div className={styles.price}>
        <PriceField label={label} priceScale={position.instrument?.price_scale ?? null} value={position.texts[at]} onChange={(text) => { position.setText(at, text) }} {...(error !== undefined ? { error } : {})} />
      </div>
      <div className={styles.notes} data-price-note={at}>
        {at === 'entry'
          ? <LiveEntry accountId={plan.accountId} symbol={position.symbol} direction={position.direction} entryText={position.texts.entry} place={position.placeEntry} />
          : plan.oneR.notes(undefined, plan.namer)?.[at]}
      </div>
    </>
  )
}
