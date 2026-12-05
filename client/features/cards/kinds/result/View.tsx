import { netMinor } from '../../../../../shared/money.ts'
import { CardShell, Money } from '../../../../design/index.ts'
import { BrokerClock, BrokerCostsLine } from '../../broker-facts/BrokerFacts.tsx'
import { ExitLine } from '../../broker-facts/ExitFacts.tsx'
import { ExitWhyLine } from '../../../exit-why/ExitWhy.tsx'
import { useClosedPart } from '../../broker-facts/exitFacts.ts'
import { MoodAfterResult } from '../../../day-mood/MoodAfterResult.tsx'
import { AfterResultLine } from '../../../after-result/AfterResultLine.tsx'
import { useAfterResult } from '../../../after-result/facts.ts'
import { useBalanceVeil } from '../../../day-rules/dayRules.ts'
import { Veiled } from '../../../day-rules/Veiled.tsx'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import styles from '../shared.module.css'
import { MarkedText } from '../../../text-marks/MarkedText.tsx'
import { TipSlot } from '../../../tips/TipCard.tsx'
import { SettledTradeLine, useResultTrade } from '../../../settled-link/SettledTradeLine.tsx'
import { resultGroundOf } from './ground.ts'

/**
 * The only kind that moves the balance, and the only one that fills the rail.
 *
 * Profit and loss are separate non-negative columns — the sign lives in which column it is
 * (SPEC.md §4) — so the amount shown is whichever one is non-zero, in its own colour. A flat
 * result shows a plain zero rather than a green one.
 *
 * **The rail prints no currency**, though the props carry one. The month header states it once,
 * and repeating it down the column costs ~40px of a rail that `CardList` clips with
 * `overflow: hidden` — where the first thing to go is the leading digit of a six-figure balance,
 * silently. A balance missing a digit is not a cosmetic problem; it is a wrong number on screen.
 */
export function ResultView({ card, chip, balanceAfterMinor, actions, dateNote, media, fold, marks, currency }: CardViewProps) {
  // Not `profit_minor ?? 0`: a Result with no money is a row three layers refuse, and showing it as
  // a flat zero would hide that it exists. `netMinor` says so instead.
  const net = netMinor(card)
  // G8 (D-667): with the balance hidden today, today's net and the balance after it are «••••».
  const veiled = useBalanceVeil(card.account_id).veiled(card.day)
  // Its own figure's ground once its trade is closed whole, or it settles none (UX-13 item 2, D-1151) — never its trade's net.
  const trade = useResultTrade(card)
  // The part of the trade this result closed — null when it closed the whole, or the volume is not known.
  const closedPartOf = useClosedPart(card.id)
  // The close that ended its position, and his answers at it (HOUG-1) — the last part of a split close included.
  const afterResult = useAfterResult(card.id)

  return (
    <>
    <CardShell
      kind={chip}
      time={clockTime(card.occurred_at)}
      dateTime={card.occurred_at}
      // The closing deal's own clock beside his (23B-1d), as on a `#trade`: `12:12`, and under it `broker 11:42:25`.
      stamp={<BrokerClock stamp={card.mt5_broker_time} day={card.day} at={card.occurred_at} />}
      actions={actions}
      dateNote={dateNote}
      media={media}
      fold={fold}
      marks={marks}
      ground={resultGroundOf({ net_minor: net, trade, veiled })}
      amount={
        <Veiled veiled={veiled}>
          {net === 0 ? <Money minor={0} /> : <Money minor={Math.abs(net)} tone={net > 0 ? 'profit' : 'loss'} signed />}
        </Veiled>
      }
      balance={balanceAfterMinor === null ? undefined : <Veiled veiled={veiled}><Money minor={balanceAfterMinor} /></Veiled>}
    >
      {/* The #trade it closed, when this day holds it, and a press to it (UX-8 B4) — nothing for another day's. */}
      <SettledTradeLine card={card} />
      {/* What the closing deal charged — already inside the net above, shown so it can be read (23B-1d, D-331's expiry). */}
      <BrokerCostsLine facts={card} currency={currency} />
      {/* What it was filled at, and how far from the stop or the target it was — the second derived, never stored (D-462). */}
      <ExitLine card={card} />
      {/* His reason beside MetaTrader's (GREEN-3 C) — nothing when he gave none. */}
      <ExitWhyLine card={card} />
      {card.body !== '' && (
        <p className={styles.body} dir="auto" data-prose>
          <MarkedText text={card.body} marks={card.body_marks} />
        </p>
      )}
    </CardShell>
    {/*
      Under the card, outside its fold — a day opens folded, and the question is asked at the close. The close that ended
      a position MetaTrader held: his answers after it, the dialog's three (HOUG-1, D-1024). Any other close of the whole
      — one he typed, settling nothing — keeps «حالت الان؟» (GREEN-2 item 2b); a part closed leaves the position open.
    */}
    {afterResult !== null ? <AfterResultLine fact={afterResult} />
      : closedPartOf === null && <MoodAfterResult accountId={card.account_id} day={card.day} closedAt={card.occurred_at} />}
    {/* The mentor's tip of this close's moment — the day's first or second loss, or a planned win (MENTOR-1B). */}
    <TipSlot slot="RESULT_MOOD" variant="compact" cardId={card.id} />
    </>
  )
}
