import { useState } from 'react'

import { formatMinor } from '../../../shared/money.ts'
import { formatScaled, parseDecimalToScaled } from '../../../shared/price.ts'
import { riskPctBpOf } from '../../../shared/risk.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Field, TextInput } from '../../design/index.ts'
import { WeightBreakdown } from '../day-context/WeightBreakdown.tsx'
import { weightFor } from '../day-context/weightInputs.ts'
import { useDayGuard, watchedSizing } from '../live-guard/dayGuard.tsx'
import { lotsUnderCeiling, todaysCeiling } from '../live-guard/index.ts'
import { SIZING_WORDS } from '../sizing/locale/index.ts'
import { ceilingCapLines } from '../sizing/ceilingCapText.ts'
import { openRiskCapText } from '../sizing/openRiskCap.ts'
import { formatLots } from '../cards/risk/format.ts'
import { LIVE_TRADE_WORDS } from './locale/index.ts'
import { nextAdd } from './nextAdd.ts'
import { usePlanFromCard } from './planFromCard.ts'
import { ShutTip, usePlanBirth } from '../day-pause/index.ts'
import styles from './LiveTrade.module.css'

/**
 * **«افزودن بعدی»** (FIELD-1B item 3, D-580): what the next leg of this card's pyramid may risk now, and the lots at
 * the distance he types — the sizing panel's own answer, from the day's one read of the guard (`dayGuard.tsx`). It
 * writes nothing; «پلن» opens a seeded #plan form through the calculator's path, and the save is his.
 */
export function NextAddBlock({ card, symbol, instrument, quote, currency }: {
  card: Card
  symbol: string
  instrument: Instrument | null
  quote: { readonly bid_scaled: number; readonly ask_scaled: number } | null
  currency: string
}) {
  const words = useWords(LIVE_TRADE_WORDS).next
  const sizingWords = useWords(SIZING_WORDS)
  const guard = useDayGuard()
  const watched = watchedSizing(guard, card.account_id)
  const plan = usePlanFromCard()
  const shut = usePlanBirth(card.account_id) // a new plan while the day is paused (PAUSE-1, D-1124)
  // Prefilled with this leg's own stop when set, as a distance in the price's units (owner's ruling: never points).
  const [text, setText] = useState(() => (instrument === null || card.entry_price_scaled === null || card.stop_price_scaled === null
    ? '' : formatScaled(Math.abs(card.entry_price_scaled - card.stop_price_scaled), instrument.price_scale)))
  const direction = card.direction
  if (direction === null) return null

  const head = <p className={styles.nextTitle}>{words.title}</p>
  if (watched === null) return <div className={styles.next} data-next-add="today-only">{head}<p className={styles.note}>{words.todayOnly}</p></div>
  if (watched.sizing === null) return <div className={styles.next} data-next-add="not-read">{head}<p className={styles.note}>{sizingWords.notRead}</p></div>

  const distanceScaled = (() => {
    if (instrument === null || text.trim() === '') return null
    try {
      return parseDecimalToScaled(text.trim(), instrument.price_scale, 'price')
    } catch {
      return null
    }
  })()
  const weight = weightFor(watched.weights, { direction, symbol, drawdown: 'in-limit' })
  const add = nextAdd({
    budget: watched.budget, sizing: watched.sizing, symbol, direction, instrument, quote, distanceScaled, weightBp: weight?.applied_bp ?? null, prop: watched.prop, propDrawdown: watched.propDrawdown,
  })
  const { answer } = add
  const money = (minor: number): string => `${formatMinor(minor)} ${currency}`
  const sized = answer.size.state === 'sized' ? answer.size : null
  // Above the ceiling of a new plan the form opens at the ceiling instead (D-1256): the add's own size is the app's, not his.
  const own = lotsUnderCeiling(todaysCeiling(guard, card.account_id, symbol), sized?.volume_lots_hundredths ?? null, { instrument, entryScaled: add.entry_scaled, stopScaled: add.stop_scaled })
  const seed = plan === undefined || sized === null || add.entry_scaled === null || add.stop_scaled === null ? null : {
    symbol, direction, entry_price_scaled: add.entry_scaled, stop_price_scaled: add.stop_scaled, target_price_scaled: null, ...(own === null ? {} : { volume_lots_hundredths: own }),
  }

  return (
    <div className={styles.next} data-next-add="sized">
      {head}
      <div className={styles.nextHead}>
        <div className={styles.distance}>
          <Field label={words.distance}>
            {({ id, describedBy, invalid }) => (
              <TextInput id={id} aria-describedby={describedBy} invalid={invalid} inputMode="decimal" dir="ltr"
                value={text} onChange={(event) => { setText(event.target.value) }} data-next-add-input="distance" />
            )}
          </Field>
        </div>
        {seed !== null && plan !== undefined && (
          <ShutTip shut={shut}>
            <Button variant="ghost" size="sm" title={shut === null ? words.planHint : undefined} aria-disabled={shut === null ? undefined : true} onClick={() => { if (shut === null) plan(seed) }} data-next-add-plan>{words.plan}</Button>
          </ShutTip>
        )}
      </div>
      <p className={styles.quote} data-next-add-answer>
        {answer.allowed_minor !== null && <span data-next-add-fact="allowed">{sizingWords.allowed(money(answer.allowed_minor))}</span>}
        {sized !== null && <span data-next-add-fact="lots"> · {sizingWords.lots(formatLots(sized.volume_lots_hundredths), money(sized.risk_minor))}</span>}
        {answer.open_risk_cap !== null && <span data-next-add-fact="open-risk-cap"> · {openRiskCapText(answer.open_risk_cap, sizingWords, money)}</span>}
        {ceilingCapLines(answer.ceiling_cap, sizingWords, money).map(({ key, text }) => <span key={key} data-next-add-fact={key}> · {text}</span>)}
      </p>
      <WeightBreakdown weight={weight} inputs={watched.weights} baseRiskBp={answer.allowed_minor === null || watched.balanceAtDayStartMinor === null ? null : riskPctBpOf(answer.allowed_minor, watched.balanceAtDayStartMinor)} />
      {add.breakEven.state === 'all' ? (
        <p className={styles.note} data-next-add-b6="all">{words.allBreakEven}</p>
      ) : (
        <>
          {add.breakEven.legs.map((leg) => <p key={leg} className={styles.blocked} role="status" data-next-add-b6={leg}>{words.legNotYet(String(leg))}</p>)}
          {add.breakEven.unnumbered && <p className={styles.blocked} role="status" data-next-add-b6="unnumbered">{words.someNotYet}</p>}
        </>
      )}
      {add.maxAdds && <p className={styles.blocked} role="status" data-next-add-blocked="max-adds">{words.maxAdds}</p>}
      {add.blocked.map((reason) => <p key={reason} className={styles.blocked} role="status" data-next-add-blocked={reason}>{reason === 'symbol-cap-full' ? sizingWords.symbolCapFull(symbol) : sizingWords.blocked[reason]}</p>)}
      {add.belowMin && <p className={styles.blocked} role="status" data-next-add-blocked="below-min">{words.belowMin}</p>}
      {sized !== null && !sized.cost_known && <p className={styles.note} data-next-add-cost="unknown">{sizingWords.costUnknown}</p>}
    </div>
  )
}
