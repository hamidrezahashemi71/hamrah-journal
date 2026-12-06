import { CardShell } from '../../../../design/index.ts'
import { BrokerClock, BrokerCostsLine } from '../../broker-facts/BrokerFacts.tsx'
import { OrderTypeLine } from '../../broker-facts/OrderTypeLine.tsx'
import { CopyFigure } from '../../risk/CopyFigure.tsx'
import { PositionSummary } from '../../risk/PositionSummary.tsx'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import { tradeCompactNetOf, tradeGroundOf } from './ground.ts'
import { OutcomeLine } from './outcome/OutcomeLine.tsx'
import { TradeCompactNet } from './outcome/TradeCompactNet.tsx'
import { useTradeOutcome } from './outcome/useTradeOutcome.ts'
import { EntryTypeLine } from '../../../entry-type/EntryTypeLine.tsx'
import { LiveTrade } from '../../../live-trade/LiveTrade.tsx'
import { PyramidLine } from './pyramid/PyramidFields.tsx'
import { MistakeSuggestions } from './review/MistakeSuggestion.tsx'
import { ReviewLine } from './review/ReviewLine.tsx'
import { StampLine } from './stamps/StampLine.tsx'
import { BreakoutLine } from '../../../breakouts/BreakoutLine.tsx'
import { TradeGapLine } from '../../../edge-health/TradeGapLine.tsx'
import { StopLines } from './stops/StopLines.tsx'
import styles from '../shared.module.css'
import { MarkedText } from '../../../text-marks/MarkedText.tsx'
import { ContextLine } from '../../../trade-context/ContextAsk.tsx'
import { TradePlanLine } from '../../../settled-link/SettledTradeLine.tsx'
import { OpenedInPauseLine } from '../../../day-pause/index.ts'
import { LiveTradeSign, useLiveSign } from '../../../live-trade/index.ts'

/**
 * The entry itself. What it earned is a Result, not a Trade.
 *
 * The position line reads identically to a Plan's, in the same place, and that is deliberate:
 * Part 2 §10 gives the two kinds the same columns so that *"did I do what I said I would?"* can be
 * answered — and the first way it gets answered is by his eye, running down a day and comparing
 * the two lines. The comparison as a computed statistic is a later phase with its own trigger.
 *
 * **Closed whole, it wears its net's ground** — as its plan does — and in «فشرده» carries that net as its one figure
 * (UX-13 item 2, Q3 = B; D-1151): one reading (`useTradeOutcome`) for the outcome line, the ground and the figure.
 * **Open in MetaTrader now, it wears its sign in its chip and breathes** (UX-13 item 3, D-1165): one answer (`useLiveSign`)
 * for both — the day's one guard read and the page's one freshness.
 */
export function TradeView({ card, chip, actions, dateNote, media, fold, marks, instruments, currency, ask }: CardViewProps) {
  const reading = useTradeOutcome(card)
  const live = useLiveSign(card)
  const compactNet = fold?.shown === 'compact' ? tradeCompactNetOf(reading) : null
  return (
    <>
    <CardShell
      kind={chip}
      sign={<LiveTradeSign sign={live} />}
      time={clockTime(card.occurred_at)}
      dateTime={card.occurred_at}
      actions={actions}
      dateNote={dateNote}
      // The broker's own clock beside his (day 23A): `12:05`, and under it `broker 11:35:33`.
      stamp={<BrokerClock stamp={card.mt5_broker_time} day={card.day} at={card.occurred_at} />}
      media={media}
      fold={fold}
      marks={marks}
      meta={card.timeframe ?? undefined}
      ground={tradeGroundOf(reading, live)}
      amount={compactNet === null ? undefined : <TradeCompactNet net_minor={compactNet} veiled={reading.veiled} />}
    >
      <PositionSummary
        card={card}
        instruments={instruments}
        currency={currency}
        // The same four figures as a plan's, copied the same way (14e, D-217): the columns are identical by
        // construction, and he copies a trade's too. 14b's plan-only restriction was an unevidenced guess.
        copy={(field, instrument) => <CopyFigure field={field} card={card} instrument={instrument} />}
      />
      {/* The #plan it was recorded from, on this day, and a press to it — B4's line (UX-9 4d); nothing with no plan. */}
      <TradePlanLine card={card} />
      {/* What stood behind it when he took it — session, trade N, plan age, the gap since a loss, his mood (GREEN-1). */}
      <StampLine cardId={card.id} />
      {/* «در مکث باز شد» — opened by hand inside one of his pauses (PAUSE-1, ruled; D-1125): a fact, never a guard line. */}
      <OpenedInPauseLine card={card} />
      {/* His five context answers after the open, once written (SMB7-B) — one read-only line; nothing if never asked. */}
      <ContextLine cardId={card.id} />
      {/* The breakout snapshot of its entry (BRK-1, D-873) — one read-only line. */}
      <BreakoutLine cardId={card.id} />
      {/* Taken from a shadow signal: the backtest's walk of that signal beside it, and the gap (SIG-C, D-889). */}
      <TradeGapLine cardId={card.id} currency={currency} />
      {/* Who saw the stop set, and the two stops never used for risk (23C-2, Addendum A). */}
      <StopLines card={card} instruments={instruments} />
      {/* Which leg of a pyramid it is, when it is an add (5L-B2) — the sync's proposal, his to correct in the form. */}
      <PyramidLine card={card} />
      {/* Setup · plan · mistakes, with a dash where he has not answered — so a missing tag is seen by scanning (session 6). */}
      <ReviewLine card={card} />
      {/* A mistake its own stored facts suggest, once closed (SMB7-A): one press records the tag, «نه» never asks again. */}
      <MistakeSuggestions card={card} layout="full" />
      {/* Its plan's entry type (GREEN-3 A) — read through the link, never copied. */}
      <EntryTypeLine card={card} />
      {/* How its opening order was placed — «سفارش: Stop», MetaTrader's word, nothing when not read (GREEN-4, D-983). */}
      <OrderTypeLine card={card} />
      {/* How it ended, from the cards that settle it — derived, never stored (UX-2, D-382). */}
      <OutcomeLine card={card} instruments={instruments} currency={currency} />
      {/* What the broker charged, read off the deal (21B) — shown since 23A, as the display guard demanded. */}
      <BrokerCostsLine facts={card} currency={currency} />
      {/* «قیمت لحظه‌ای» while the position is open (FIELD-1B): display only, stored nowhere, and off until he presses it. */}
      <LiveTrade card={card} instruments={instruments} currency={currency} />
      {card.body !== '' && (
        <p className={styles.body} dir="auto" data-prose>
          <MarkedText text={card.body} marks={card.body_marks} />
        </p>
      )}
    </CardShell>
    {/*
      Holden's five questions (SMB7-B): under the card, outside its fold — a day opens folded, and they are asked while the
      position is open — as «حالت الان؟» sits under a result. Built by the list; never over the card (S5).
    */}
    {ask}
    </>
  )
}
