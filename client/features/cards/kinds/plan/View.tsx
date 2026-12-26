import { CancelLine } from '../../../plan-cancel/CancelLine.tsx'
import { useWords } from '../../../../app/locale/useWords.ts'
import { CardShell } from '../../../../design/index.ts'
import { definitionFor } from '../../../../../shared/instrument-definition.ts'
import { AutoLinkLine } from '../../../breakouts/AutoLinkLine.tsx'
import { BreakoutLine } from '../../../breakouts/BreakoutLine.tsx'
import { OutcomeBadge } from '../../../breakouts/OutcomeBadge.tsx'
import { EntryTypeLine } from '../../../entry-type/EntryTypeLine.tsx'
import { PLAN_BUILD_WORDS } from '../../../plan-build/locale/index.ts'
import { ExecutionRulesBlock } from '../../../plan-build/PlanBuildParts.tsx'
import { ScenarioLine } from '../../../scenarios/ScenarioLine.tsx'
import { PlanTradeLine, usePlanTrade } from '../../../settled-link/SettledTradeLine.tsx'
import { useSettingsLists } from '../../../settings/lists.ts'
import { CopyFigure } from '../../risk/CopyFigure.tsx'
import { BreakEvenPart, PositionSummary } from '../../risk/PositionSummary.tsx'
import { clockTime } from '../../time.ts'
import { figureIsCopied, ordersOfPlan } from './parts/halves.ts'
import { PlanHalves } from './parts/PlanHalves.tsx'
import { PlanPrices } from './prices/PlanPrices.tsx'
import { OrderStrip } from './strip/OrderStrip.tsx'
import { REVIEW_WORDS } from '../trade/review/locale/index.ts'
import { setupName } from '../trade/review/setupName.ts'
import type { CardViewProps } from '../types.ts'
import styles from '../shared.module.css'
import { MarkedText } from '../../../text-marks/MarkedText.tsx'
import { usePlanClosures } from '../../../plan-closure/closures.ts'
import { PLAN_CLOSURE_WORDS } from '../../../plan-closure/locale/index.ts'
import { planInactivityOf } from './inactive.ts'
import { planGroundOf } from './ground.ts'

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
export function PlanView({ card, chip, actions, dateNote, media, fold, marks, instruments, currency, closure, offer, order }: CardViewProps) {
  const review = useWords(REVIEW_WORDS)
  const { setups } = useSettingsLists()
  const build = useWords(PLAN_BUILD_WORDS)
  // A plan he let go of or marked missed reads as no longer acting, at a glance (UX-8 A6, D-980).
  const inactive = planInactivityOf(card, usePlanClosures())
  const states = useWords(PLAN_CLOSURE_WORDS).state
  // It breathes while its order is in MetaTrader, and wears its trade's outcome once it closed (UX-11 items 16, 17).
  const traded = usePlanTrade(card)
  const ground = planGroundOf({ inactive: inactive !== null, order: order ?? 'none', outcome: traded.outcome, veiled: traded.veiled })
  return (
    <CardShell
      kind={chip}
      time={clockTime(card.occurred_at)}
      dateTime={card.occurred_at}
      actions={actions}
      dateNote={dateNote}
      media={media}
      fold={fold}
      marks={marks}
      tone={inactive === null ? 'active' : 'inactive'}
      ground={ground}
      glance={<PlanPrices card={card} instruments={instruments} />}
      meta={inactive === null ? (card.timeframe ?? undefined) : <>{card.timeframe}<span className={styles.stateChip} data-plan-state={inactive}>{states[inactive]}</span></>}
    >
      <PositionSummary
        card={card}
        instruments={instruments}
        currency={currency}
        rrCompanion={(rr) => <BreakEvenPart rrHundredths={rr} />}
        // Into MetaTrader's ticket (14b, D-207), as `TradeView` (14e, D-217) — but never a two-target plan's total or first target (D-1249).
        copy={(field, instrument) => figureIsCopied(card, field) && <CopyFigure field={field} card={card} instrument={instrument} />}
      />
      {/* A two-target plan's halves, and what stays his by hand (PLAN-PARTS-2). */}
      <PlanHalves card={card} instruments={instruments} />
      {/* The #trade recorded from it, on this day, and a press to it — B4's line (UX-9 4d); nothing before a trade. */}
      <PlanTradeLine card={card} currency={currency} />
      {/* «لغو ساختاری» among its figures (PLAN-CANCEL-1A): the level, «ساعت انقضا», his reason — stays after a fill. */}
      <CancelLine card={card} instruments={instruments} />
      {/* The order still to be typed into MetaTrader (WRAP-1 item 4b): a plan it holds no ticket for, and not closed — one per half. */}
      {card.mt5_ticket === null && closure === undefined && ordersOfPlan(card).map((order, index) => <OrderStrip key={index} card={order} instruments={instruments} />)}
      {card.setup_id !== null && <p className={styles.fact} dir="auto" data-plan-setup={card.setup_id}>{review.line.setup(setupName(card.setup_id, review, setups))}</p>}
      {/* How he means to get in (GREEN-3 A) — the mechanism; the setup above is the context. */}
      <EntryTypeLine card={card} />
      <ScenarioLine card={card} />
      {/* BRK-1 (D-873): the #analysis the journal linked by itself, with its undo — and the breakout snapshot of its save;
          BRK-2 (D-876): what price did after it, once its broker day is over. */}
      <AutoLinkLine card={card} />
      <BreakoutLine cardId={card.id} />
      <OutcomeBadge cardId={card.id} />
      {/* PLAN-3 (D-837, D-838): its grade, and the rules it is to be executed by — read-only. */}
      {card.grade !== null && <p className={styles.fact} data-plan-grade={card.grade}>{build.grade.line(card.grade)}</p>}
      <ExecutionRulesBlock card={card} priceScale={definitionFor(instruments, card.symbol)?.price_scale ?? null} />
      {closure}
      {offer !== undefined && <p className={styles.fact} data-plan-offer>{offer}</p>}
      {card.body !== '' && (
        <p className={styles.body} dir="auto" data-prose>
          <MarkedText text={card.body} marks={card.body_marks} />
        </p>
      )}
    </CardShell>
  )
}
