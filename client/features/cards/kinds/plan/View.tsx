import { useWords } from '../../../../app/locale/useWords.ts'
import { CardShell } from '../../../../design/index.ts'
import { EntryTypeLine } from '../../../entry-type/EntryTypeLine.tsx'
import { ScenarioLine } from '../../../scenarios/ScenarioLine.tsx'
import { useSettingsLists } from '../../../settings/lists.ts'
import { CopyFigure } from '../../risk/CopyFigure.tsx'
import { BreakEvenPart, PositionSummary } from '../../risk/PositionSummary.tsx'
import { clockTime } from '../../time.ts'
import { OrderStrip } from './strip/OrderStrip.tsx'
import { REVIEW_WORDS } from '../trade/review/locale/index.ts'
import { setupName } from '../trade/review/setupName.ts'
import type { CardViewProps } from '../types.ts'
import styles from '../shared.module.css'

/**
 * The commitment, before the fact. What he intended — never what happened; that is a Trade.
 *
 * The position line comes **first**, above the words, and that ordering is the point of the card:
 * a plan is read to answer "what was I going to do, and at what size?", and the prose is the
 * reasoning behind it. On a Trade the same component sits in the same place, so the two can be
 * compared by eye down a day.
 *
 * Under it, since 0030 (PLAN-1): the setup he means to take it with, in the words a trade's line uses, and where the
 * plan stands among its either/or alternatives (`ScenarioLine`). Both are absent on a plan that names neither.
 *
 * Between the two, while the order is still his to place, the order strip (WRAP-1 item 4b): the figures in MetaTrader's
 * order, each a copy target.
 */
export function PlanView({ card, definition, actions, dateNote, media, fold, marks, instruments, currency, closure, offer }: CardViewProps) {
  const review = useWords(REVIEW_WORDS)
  const { setups } = useSettingsLists()
  return (
    <CardShell
      kind={definition}
      time={clockTime(card.occurred_at)}
      dateTime={card.occurred_at}
      actions={actions}
      dateNote={dateNote}
      media={media}
      fold={fold}
      marks={marks}
      meta={card.timeframe ?? undefined}
    >
      <PositionSummary
        card={card}
        instruments={instruments}
        currency={currency}
        rrCompanion={(rr) => <BreakEvenPart rrHundredths={rr} />}
        // Into MetaTrader's ticket (14b, D-207). `TradeView` passes the same slot since 14e (D-217).
        copy={(field, instrument) => <CopyFigure field={field} card={card} instrument={instrument} />}
      />
      {/* The order still to be typed into MetaTrader (WRAP-1 item 4b): a plan it holds no ticket for, and not closed. */}
      {card.mt5_ticket === null && closure === undefined && <OrderStrip card={card} instruments={instruments} />}
      {card.setup_id !== null && <p className={styles.fact} dir="auto" data-plan-setup={card.setup_id}>{review.line.setup(setupName(card.setup_id, review, setups))}</p>}
      {/* How he means to get in (GREEN-3 A) — the mechanism; the setup above is the context. */}
      <EntryTypeLine card={card} />
      <ScenarioLine card={card} />
      {closure}
      {offer !== undefined && <p className={styles.fact} data-plan-offer>{offer}</p>}
      {card.body !== '' && (
        <p className={styles.body} dir="auto" data-prose>
          {card.body}
        </p>
      )}
    </CardShell>
  )
}
