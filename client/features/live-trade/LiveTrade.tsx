import { definitionFor } from '../../../shared/instrument-definition.ts'
import { liveTrade } from '../../../shared/live-trade.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Money } from '../../design/index.ts'
import { useSettlingCards } from '../cards/settlements/settlements.ts'
import { signedR } from '../cards/kinds/trade/outcome/excursionText.ts'
import { STOP_WORDS } from '../cards/kinds/trade/stops/locale/index.ts'
import { durationText } from '../cards/kinds/trade/stops/stopLines.ts'
import { ageSeconds, isStale, mayGoLive, positionMatches } from './livePoll.ts'
import { LIVE_TRADE_WORDS } from './locale/index.ts'
import { NextAddBlock } from './NextAddBlock.tsx'
import { useLiveTrade } from './useLiveTrade.ts'
import styles from './LiveTrade.module.css'

/**
 * **«قیمت لحظه‌ای» on an open #trade card** (FIELD-1B, D-578 … D-581): the quote, three live figures and the next add —
 * while he has pressed it, and only then. Display only: nothing here is stored, and the card's own figures — the
 * recorded risk, its R — stay on the stop when set (Addendum B §3, D-299).
 */
export function LiveTrade({ card, instruments, currency }: { card: Card; instruments: readonly Instrument[]; currency: string }) {
  const settling = useSettlingCards(card.id)
  if (card.symbol === null || card.mt5_position_ticket === null || !mayGoLive(card, settling)) return null
  return <Live card={card} symbol={card.symbol} ticket={card.mt5_position_ticket} instruments={instruments} currency={currency} />
}

function Live({ card, symbol, ticket, instruments, currency }: { card: Card; symbol: string; ticket: string; instruments: readonly Instrument[]; currency: string }) {
  const words = useWords(LIVE_TRADE_WORDS)
  const { units } = useWords(STOP_WORDS)
  const live = useLiveTrade(card.account_id, symbol, ticket)
  const { poll, reading, nowMs } = live
  const on = poll.state === 'on'
  const instrument = definitionFor(instruments, symbol)
  const stale = isStale(reading, nowMs, live.intervalMs)
  const age = ageSeconds(reading, nowMs)
  const { quote } = reading
  // A position that is not this card's trade is said, and figures nothing (D-579).
  const mismatch = reading.position !== null && !positionMatches(card, reading.position)
  const position = mismatch ? null : reading.position
  const price = (scaled: number): string => formatScaled(scaled, quote?.price_scale ?? instrument?.price_scale ?? 1)
  const signedPrice = (scaled: number): string => `${scaled < 0 ? '−' : scaled > 0 ? '+' : ''}${price(Math.abs(scaled))}`
  const figures = quote === null || position === null || instrument === null || instrument.price_scale !== quote.price_scale ? null : liveTrade({
    direction: position.direction, instrument, position, quote,
    initialStopScaled: card.stop_price_scaled, cardEntryScaled: card.entry_price_scaled,
    opening: card.commission_minor === null || card.volume_lots_hundredths === null ? null : { commission_minor: card.commission_minor, volume_lots_hundredths: card.volume_lots_hundredths },
  })
  const money = (minor: number) => <Money minor={Math.abs(minor)} tone={minor < 0 ? 'loss' : minor > 0 ? 'profit' : 'plain'} signed={minor !== 0} currency={currency} />

  return (
    <div className={styles.live} data-live-trade={poll.state}>
      {poll.state === 'stopped' && poll.why === 'closed' ? (
        <p className={styles.note} role="status" data-live-closed>{words.closed}</p>
      ) : (
        <Button variant="ghost" size="sm" aria-pressed={on} title={words.startHint} onClick={live.press} data-live-toggle>
          {on ? words.stop : words.start}
        </Button>
      )}
      {on && (
        <>
          {quote !== null && age !== null && (
            <p className={`${styles.quote} ${stale ? styles.stale : ''}`} data-live-quote data-live-stale={stale ? '' : undefined}>
              {words.quote(price(quote.bid_scaled), price(quote.ask_scaled), durationText(age, units))}
              {stale && <span className={styles.mark}>{words.stale}</span>}
            </p>
          )}
          {mismatch && <p className={styles.note} role="status" data-live-problem="mismatch">{words.mismatch}</p>}
          {reading.problem !== null && <p className={styles.note} role="status" data-live-problem={reading.problem}>{words[reading.problem]}</p>}
          {figures !== null && (
            <dl className={`${styles.figures} ${stale ? styles.stale : ''}`} data-live-figures>
              <dt>{words.pnl}</dt>
              {/* Each figure line is one left-to-right run: money · R, never reordered around the dot in Farsi. */}
              <dd data-live-figure="pnl"><bdi dir="ltr">{money(figures.pnl_minor)}{figures.pnl_r_hundredths === null ? null : ` · ${signedR(figures.pnl_r_hundredths)}`}</bdi></dd>
              <dt>{words.toBreakEven}</dt>
              <dd data-live-figure="break-even"><bdi dir="ltr">{signedPrice(figures.beyond_break_even_scaled)}</bdi> {words.breakEvenAt(price(figures.break_even_scaled))}</dd>
              <dt>{words.locked}</dt>
              <dd data-live-figure="locked">
                {figures.locked.state === 'no-stop' ? words.noStop : (
                  <bdi dir="ltr">{money(figures.locked.minor)}{figures.locked.r_hundredths === null ? null : ` · ${signedR(figures.locked.r_hundredths)}`}</bdi>
                )}
              </dd>
            </dl>
          )}
          {figures !== null && !figures.cost_known && <p className={styles.note} data-live-cost="unknown">{words.costUnknown}</p>}
          {!mismatch && <NextAddBlock card={card} symbol={symbol} instrument={instrument} quote={quote} currency={currency} />}
        </>
      )}
    </div>
  )
}
