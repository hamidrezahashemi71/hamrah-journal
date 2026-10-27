import { tradeExcursion } from '../../../../../../shared/excursion.ts'
import { targetTouchedUnfilled } from '../../../../../../shared/exit-slippage.ts'
import { definitionFor } from '../../../../../../shared/instrument-definition.ts'
import { formatScaled } from '../../../../../../shared/price.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import { tradeOutcome } from '../../../../../../shared/trade-outcome.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { Money } from '../../../../../design/index.ts'
import { brokerClockText } from '../../../broker-facts/brokerFacts.ts'
import { ExitFigures } from '../../../broker-facts/ExitFacts.tsx'
import { formatRr } from '../../../risk/format.ts'
import { useBalanceVeil } from '../../../../day-rules/dayRules.ts'
import { Veiled } from '../../../../day-rules/Veiled.tsx'
import { useSettlingCards } from '../../../settlements/settlements.ts'
import { useDateVeil } from '../../../../sim/dateVeil.ts'
import { CloseClock } from './CloseClock.tsx'
import { excursionTexts } from './excursionText.ts'
import { OUTCOME_WORDS } from './locale/index.ts'
import styles from './OutcomeLine.module.css'

/** A symbol, not a word: the same in both languages, so it is no locale's (`parity.test.ts`). */
const R = 'R'
const NO_R = '—'
/** The two excursions' names: what he calls them, the same in both languages (owner's brief, 2026-10-12). */
const MFE = 'MFE'
const MAE = 'MAE'

/**
 * **How the trade ended, on the trade's own card** (UX-2, D-382): when it was closed on the broker's clock — and, since
 * EXIT-PRICE part 1, at what price and how far from its stop or target, one entry per close — the whole
 * trade's net, that net as a multiple of the initial risk, and the stop at close. Derived each time from the cards
 * that settle it (`tradeOutcome`); nothing here is stored, and a trade nothing settles says so.
 *
 * **And how far it went for him and against him** (EXIT-PRICE part 2, D-476): MFE and MAE in R — as price moves when
 * the trade has no stop when set — and the share of the favourable move he kept. Read from the card's own four
 * columns by `tradeExcursion`, which is not `tradeOutcome`: nothing of it enters the net or the R beside it. A trade
 * that holds no reading shows none of the three.
 *
 * The stop at close is **shown** here and nowhere computed with: R is `tradeOutcome`'s, from the stop when set
 * alone, and reads "—" when there was none (D-378 — this file is on that guard's list for the one line that prints it).
 *
 * The same line serves the card and its edit form, where it is a read-only summary. It is deliberately not an
 * `aria-live` read-out of label-then-value spans: `screen-vs-row.ts` holds that shape against the card's own row, and
 * these figures are other cards'.
 */
export function OutcomeLine({ card, instruments, currency }: { card: Card; instruments: readonly Instrument[]; currency: string }) {
  const words = useWords(OUTCOME_WORDS)
  const settling = useSettlingCards(card.id)
  const instrument = definitionFor(instruments, card.symbol)
  const outcome = tradeOutcome(card, settling, instrument ?? undefined)
  // G8 (D-667): the net of a trade that opened or closed today is «••••» while the balance is hidden. R stays.
  const lastDay = settling.reduce((latest, one) => (one.day > latest ? one.day : latest), card.day)
  const veiled = useBalanceVeil(card.account_id).veiled(lastDay)
  // A random simulator day names no date, even a close's on another broker date (WRAP-3-LIVE item 00).
  const dates = useDateVeil() === null ? 'shown' : 'veiled'

  if (outcome.state === 'open') {
    return (
      <p className={styles.line} data-outcome="open" dir="auto">
        <span className={styles.title}>{words.title}</span>
        <span className={styles.note}>{words.open}</span>
      </p>
    )
  }

  const { net_minor: net, r_hundredths: r } = outcome
  const excursion = tradeExcursion(card)
  const went = excursion === null || instrument === null ? null : excursionTexts(excursion, instrument.price_scale)
  return (
    <p className={styles.line} data-outcome="closed" dir="auto">
      <span className={styles.title}>{words.title}</span>
      <span>
        <span className={styles.label}>{words.closed}</span>
        {outcome.closes.map((close) => (
          <span key={close.id} data-outcome-close>
            {' '}
            {close.broker_time === null ? (
              <span className={styles.note}>{words.noBrokerTime}</span>
            ) : (
              <CloseClock text={brokerClockText(close.broker_time, card.day, dates)} at={close.occurred_at} />
            )}
            {/* That close's own exit price, and its slippage when it was the stop or the target (D-462) — not R's. */}
            {settling.filter((one) => one.id === close.id).map((one) => <ExitFigures key={one.id} card={one} />)}
          </span>
        ))}
      </span>
      <span data-outcome-net>
        <span className={styles.label}>{words.net}</span>{' '}
        <Veiled veiled={veiled}>
          <Money minor={Math.abs(net)} tone={net < 0 ? 'loss' : net > 0 ? 'profit' : 'plain'} currency={currency} signed={net !== 0} />
        </Veiled>
      </span>
      <span data-outcome-r>
        {r === null ? (
          <>
            <span className={styles.label}>{R}</span> {NO_R}
            {card.stop_price_scaled === null && <span className={styles.note}> {words.rNote}</span>}
          </>
        ) : (
          <bdi dir="ltr">{`${r < 0 ? '−' : r > 0 ? '+' : ''}${formatRr(Math.abs(r))}${R}`}</bdi>
        )}
      </span>
      {went !== null && (
        <>
          <span data-outcome-mfe title={card.excursion_timeframe ?? undefined}>
            <span className={styles.label}>{MFE}</span> <bdi dir="ltr">{went.mfe}</bdi>
          </span>
          <span data-outcome-mae title={card.excursion_timeframe ?? undefined}>
            <span className={styles.label}>{MAE}</span> <bdi dir="ltr">{went.mae}</bdi>
          </span>
          {went.efficiency !== null && (
            <span data-outcome-efficiency>
              <span className={styles.label}>{words.exitEfficiency}</span> <bdi dir="ltr">{went.efficiency}</bdi>
            </span>
          )}
        </>
      )}
      {card.close_stop_scaled !== null && instrument !== null && (
        <span data-outcome-stop>
          <span className={styles.label}>{words.atClose}</span>{' '}
          <bdi dir="ltr">{formatScaled(card.close_stop_scaled, instrument.price_scale)}</bdi>
        </span>
      )}
      {/* A sell whose Bid reached its target while Ask never did (UX-5, D-500) — derived here, from stored facts. */}
      {targetTouchedUnfilled(card, settling) && <span className={styles.note} data-outcome-target-touched>{words.targetTouched}</span>}
    </p>
  )
}
