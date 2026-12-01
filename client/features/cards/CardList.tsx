import { orderThreads, threadCards } from '../../../shared/attach/thread.ts'
import { isUntouchedDraft } from '../../../shared/card-kinds/draft.ts'
import { getCardKind, kindRecordedFrom } from '../../../shared/card-kinds/index.ts'
import type { CardImage } from '../../../shared/schemas/card-image.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { PlanClosure } from '../../../shared/schemas/plan-closure.ts'
import { isLiveAt } from '../../../shared/schemas/executor-order.ts'
import type { CardPlanOffer } from '../../../shared/plan-build/offer.ts'
import type { PlanConditionEvent } from '../../../shared/schemas/plan-condition.ts'
import type { LiveEvent } from '../../../shared/schemas/live-event.ts'
import { useLanguage, useWords } from '../../app/locale/useWords.ts'
import { AttachLayer, useNesting } from '../attach/AttachLayer.tsx'
import { AttachMenuSection } from '../attach/AttachControls.tsx'
import { CardHistory } from '../card-history/CardHistory.tsx'
import { DraftMark, LiveEventLines } from '../live-cards/LiveEventLines.tsx'
import { shortDayLabel } from '../journal/month.ts'
import { ClosureControl } from '../plan-closure/ClosureControl.tsx'
import { ClosureLine } from '../plan-closure/ClosureLine.tsx'
import { HandHold } from '../plan-lapse/HandHold.tsx'
import { MissedLine } from '../missed-plan/MissedPlan.tsx'
import { ExecutorLine, OrderEndMark } from '../plan-executor/ExecutorLine.tsx'
import { OrderOffer } from '../plan-executor/OrderPrimary.tsx'
import { usePlanExecutor } from '../plan-executor/PlanExecutorContext.tsx'
import { useDateVeil } from '../sim/dateVeil.ts'
import { SweepNote } from '../plan-sweep/SweepNote.tsx'
import { usePlanFromCard } from '../live-trade/planFromCard.ts'
import { cardOfferButtons } from '../plan-build/PlanOfferButtons.tsx'
import { DuplicateMenuItem } from '../plan-duplicate/index.ts'
import { ReadLayer, ReadMenuItem, useReading } from '../read-screen/ReadLayer.tsx'
import { PromoteMenuItem } from '../lessons/Promote.tsx'
import { useChartLinesSlot } from '../../app/chartLinesSlot.ts'
import { RefMenuItem } from '../card-ref/RefMenuItem.tsx'
import { StarToggle } from '../tags/StarToggle.tsx'
import { TagChips } from '../tags/TagChips.tsx'
import { TagMenu } from '../tags/TagMenu.tsx'
import { usePressToRead } from './pressToRead.ts'
import { usePairHover } from '../settled-link/pairs.ts'
import { CardImages } from './images/CardImages.tsx'
import { useCardOrder } from './order/useCardOrder.ts'
import type { CardFolds } from './fold/useCardFolds.ts'
import { getCardKindUi, kindChipOf } from './kinds/index.ts'
import { RecordButton } from './RecordButton.tsx'
import { RowActions } from './RowActions.tsx'
import { ConditionLines } from '../plan-conditions/ConditionLines.tsx'
import { CancelNotes } from '../plan-cancel/CancelLine.tsx'
import { CARDS_WORDS } from './locale/index.ts'
import { filedElsewhere, instantDateOf } from './time.ts'
import styles from './CardList.module.css'
import { MechanicalBadge } from '../sim/player/MechanicalBadge.tsx'
import { ContextAsk } from '../trade-context/ContextAsk.tsx'
import { PrepPanel } from '../prep/PrepPanel.tsx'
import type { CardListVariant } from '../sim/player/twin.ts'
import type { PrepCardView } from '../../../shared/prep/view.ts'

/**
 * A day's cards, in order — each card, then the cards drawn under it (`threadCards`, LIVE-1 AMENDMENT A); newest thread
 * first unless he turned it (`orderThreads`, UX-10A item 2).
 *
 * **There is not one card-kind name in this file, and there must never be.** It looks a definition up in the shared
 * registry and a View up in the client registry, and renders whatever comes back. That is the whole acceptance
 * criterion of ARCHITECTURE.md §3 on the client side: adding a fifth kind changes nothing here.
 *
 * The balance passed to each View comes from the `balances` map the API returns, which is keyed
 * by the id of cards that moved the balance. A card that did not move it gets null and leaves the
 * rail empty — so the rail reprints the number exactly where it changed.
 */
interface CardListProps {
  cards: Card[]
  /** Every card's images, keyed by card id — one query for the whole day, not one per card. */
  images: Record<string, CardImage[]>
  balances: Record<string, number>
  currency: string
  /**
   * Passed through untouched to every View. Deliberately the whole list rather than the row for
   * this card's symbol: resolving it here would mean reading `card.symbol`, a column only two of
   * the five kinds carry, in the one file that must never know which kinds are which.
   */
  instruments: readonly Instrument[]
  /**
   * The ids of cards a new card may be recorded from right now — the open plans, which the server
   * derives from `linkedFrom` (D-107). Membership is the whole test: this file still reads no kind,
   * and a plan that already has its trade is simply not in the set, so it offers no second one.
   * Empty while the list is loading or the balance is unknown, so the button never appears early.
   */
  recordable: ReadonlySet<string>
  /**
   * Which cards are folded — **held by `MonthPage` since day 17 §4**, because the controls that change it now sit
   * in the sticky header, above this list. Still this view's state and still never stored (14c, D-209).
   */
  folds: CardFolds
  onEdit: (card: Card) => void
  onDelete: (card: Card) => void
  onRecord: (card: Card) => void
  /** The day's closures (23B-5), and what to re-read after a withdrawal or a reopen — the same as after any write. */
  closures: readonly PlanClosure[]
  onClosureChange: () => void
  /**
   * Cards the day's filter would hide, drawn only because he changed them in this view (FIELD-1D, plan dialog Q3) — faint,
   * and saying why, until the day or the filter changes. The filter decides; this list only draws what it was handed.
   */
  kept?: ReadonlySet<string> | undefined
  /** Said on a kept card's row. */
  keptHint?: string | undefined
  /** How many saves changed each card after its creation (FIELD-1E) — a card with none draws no history. */
  revisionCounts?: Readonly<Record<string, number>> | undefined
  /** What each saved answer's card offers «ساخت #plan» (PLAN-3, D-839), keyed by card id. */
  planOffers?: Readonly<Record<string, CardPlanOffer>> | undefined
  /** What sits under each prep card «پرپ خودکار 09:30» (PREP-1, D-940), keyed by card id — its levels' «ساخت #plan» instead of an offer. */ prepCards?: Readonly<Record<string, PrepCardView>> | undefined
  /** The day's plans' rules that fired (SIG-A engine, D-860) — one calm line each on the plan's card. */
  planConditions?: readonly PlanConditionEvent[] | undefined
  /** What each #live was born from (LIVE-1) — its event's lines on its card; data decides, no kind named. */
  liveEvents?: Readonly<Record<string, LiveEvent>> | undefined
  /** His cards, or the simulator's player's (SIM-4): «مکانیکی» where his actions would be, nothing of his on them (P5). */
  variant?: CardListVariant | undefined
}

export function CardList(props: CardListProps) {
  // Drawing a card under an older one (LIVE-1 AMENDMENT A), and reading one (READ-1) — neither on the simulator player's cards (SIM-4).
  return (
    <AttachLayer cards={props.cards} enabled={props.variant !== 'mechanical'}>
      <ReadLayer cards={props.cards} images={props.images} liveEvents={props.liveEvents} instruments={props.instruments} enabled={props.variant !== 'mechanical'}>
        <Rows {...props} />
      </ReadLayer>
    </AttachLayer>
  )
}

function Rows(props: CardListProps) {
  const { cards, images, balances, currency, instruments, recordable, folds, onEdit, onDelete, onRecord, closures, onClosureChange } = props
  const { kept, keptHint, revisionCounts, planOffers, prepCards, planConditions, liveEvents, variant = 'own' } = props
  const mechanical = variant === 'mechanical'
  const order = useCardOrder() // newest first unless he turned it (UX-10A item 2) — threads reversed whole, never split
  const foldWords = useWords(CARDS_WORDS).fold
  const language = useLanguage()
  const onPlan = usePlanFromCard()
  const planExecutor = usePlanExecutor()
  const dateVeil = useDateVeil()
  const nesting = useNesting()
  const reading = useReading()
  const pressToRead = usePressToRead()
  const pairHover = usePairHover(cards) // hovering a #result outlines its #trade, and the reverse (UX-8 B4)
  const chartLines = useChartLinesSlot() // the chart-lines module's icon, placed through its slot (D-1067)

  return (
    <>
      {/* An ordered list, because that is what a day of a journal is: the order carries meaning and
          the count is worth announcing. Each View renders an <article> inside its <li>. */}
      <ol className={styles.list} {...pairHover}>
        {orderThreads(threadCards(cards), order).map(({ card, visualDepth }) => {
          const definition = getCardKind(card.kind)
          const { View, Summary } = getCardKindUi(card.kind)
          const folded = folds.isFolded(card.id)

          // The one gate on the read side (D-051), the mirror of the one in `CardFormFrame`: a registry field, no kind named.
          // A kind with images turned off shows none even if rows somehow exist, which is the honest reading of the
          // flag — it says whether this kind *has* images, not whether it once did.
          const cardImages = definition.hasImages ? (images[card.id] ?? []) : []
          const recordsAs = recordable.has(card.id) ? kindRecordedFrom(card.kind) : null
          const closed = closures.find((one) => one.card_id === card.id)
          // Read by scanning (UX rule 9): a closed plan says so folded too — the summary while folded, the body while open.
          // A plan he marked «از دست رفت» (GREEN-3) says so in the same slot: one plan has one ending, never both.
          const ending = closed !== undefined ? <ClosureLine closure={closed} onChanged={onClosureChange} />
            : card.missed_at !== null ? <MissedLine card={card} onChanged={onClosureChange} /> : null
          // A plan sent to MetaTrader says what became of its order (EXEC-1), and one the morning's sweep decided says so (PLAN-SWEEP).
          // And what its rules met in the market (SIG-A engine), under the rest — a record, never an action.
          const fired = (planConditions ?? []).filter((event) => event.card_id === card.id)
          const more = planExecutor.ordersOf(card.id).length > 0 || planExecutor.sweepOf(card.id) !== null || fired.length > 0
          // UX-11 item 16 (D-1065): an open card's order known to be in MetaTrader — the journal's live one, his hold, or the sync's ticket.
          const inMetaTrader = recordsAs !== null && (planExecutor.ordersOf(card.id).some((one) => isLiveAt(one, Date.now())) || planExecutor.handHoldOf(card.id) !== null || card.mt5_ticket !== null)
          const closure = ending === null && !more ? undefined : <>{ending}<SweepNote cardId={card.id} /><ExecutorLine plan={card} /><CancelNotes plan={card} fired={fired} open={ending === null} /><ConditionLines events={fired} /></>
          const [edits, prep] = [revisionCounts?.[card.id] ?? 0, prepCards?.[card.id]]
          const event = liveEvents?.[card.id]

          return (
            <li
              key={card.id}
              // Where the position feed's line goes (FIELD-1G): it scrolls here and flashes the card once.
              data-card-id={card.id}
              className={kept?.has(card.id) === true ? `${styles.item} ${styles.kept}` : styles.item}
              data-filter-kept={kept?.has(card.id) === true ? '' : undefined}
              title={kept?.has(card.id) === true ? keptHint : undefined}
              // Drawn under the card above it, a step smaller, two steps at most (LIVE-1 AMENDMENT A).
              data-nest={visualDepth === 0 ? undefined : String(visualDepth)}
              {...nesting?.rowOf(card)}
              // A click READS the card (READ-1) — `clickOpensCard`'s check, and never a press that moved (a drag, UX-8 B2); «…» «خواندن» is the keyboard's.
              {...pressToRead(() => { reading?.read(card, 'surface') })}
            >
              <View
                card={card}
                definition={definition}
                chip={kindChipOf(card.kind, language)}
                balanceAfterMinor={balances[card.id] ?? null}
                currency={currency}
                instruments={instruments}
                // Built here, placed by the kind — the same threading as `actions` (D-040).
                media={cardImages.length > 0 ? <CardImages images={cardImages} /> : undefined}
                closure={closure}
                order={inMetaTrader ? 'live' : 'none'}
                // How he ends an open plan — «کنار گذاشتم», and under its ▾ «منقضی شد» and «از دست رفت» (UX-11A1 items 1 + 8) — in its body.
                // And beside it, while the account's switch is on, the manual «ثبت معامله» — the send is the header's primary — and the
                // trigger's stamp (UX-11 item 7, D-1035); with it off, «تریگر زد» or its stamp, as before (UX-8 A2). And «دستی گذاشتم» (D-1037).
                offer={!mechanical && recordsAs !== null ? <><ClosureControl card={card} onChanged={onClosureChange} /><HandHold plan={card} /><OrderOffer plan={card} record={<RecordButton kind={recordsAs.id} onRecord={() => { onRecord(card) }} place="offer" />} /></> : undefined}
                draw={mechanical ? undefined : prep !== undefined ? <PrepPanel cardId={card.id} accountId={card.account_id} view={prep} instruments={instruments} onPlan={onPlan} /> : cardOfferButtons(card.id, planOffers?.[card.id], card.account_id, instruments, onPlan)}
                // A #live's event, and «پیش‌نویس» until he touches a card the journal made (LIVE-1, P5) — data decides.
                event={event === undefined ? undefined : <LiveEventLines card={card} event={event} instruments={instruments} />}
                draft={isUntouchedDraft(card.kind, edits) || (prep?.confirmed_at === null && edits === 0) ? <DraftMark /> : undefined /* a prep card: his until «تأیید پرپ» or an edit (P5) */}
                ask={mechanical ? undefined : <ContextAsk card={card} />} // Holden's five, on an open trade of his (SMB7-B)
                fold={{
                  shown: folds.shownOf(card.id), // open, folded, or one row — «فشرده» (UX-11 item 15)
                  onOpenChange: (open) => { folds.setFolded(card.id, !open) },
                  // A single scenario's «ساخت #plan» on the folded row too: one press from the idea (PLAN-3, S2).
                  summary: <Summary card={card} />, lines: <>{closure}{planOffers?.[card.id]?.offer.holds === 'SCENARIO' ? cardOfferButtons(card.id, planOffers[card.id], card.account_id, instruments, onPlan) : undefined}</>,
                  mark: <OrderEndMark plan={card} />, label: folded ? foldWords.unfold : foldWords.fold, // the mark: a compact row's (ORDER-END-1)
                }}
                // His ★, his tags and the «…» that sets them, on every kind — built here, placed by the kind (D-040, D-595); an open
                // plan's «نمایش روی چارت» beside the ★ (UX-10A item 9), by `recordsAs` — no kind named; the module's, through its slot.
                marks={mechanical ? undefined : { star: <><StarToggle card={card} />{chartLines?.cardMark(card, recordsAs !== null)}</>, chips: <TagChips cardId={card.id} />, menu: <TagMenu cardId={card.id} first={<DuplicateMenuItem card={card} />} more={<><ReadMenuItem card={card} /><PromoteMenuItem card={card} /><AttachMenuSection card={card} /><RefMenuItem card={card} /></>} />, drag: nesting?.dragOf(card) }}
                // Built here, placed by the kind. The list still names no kind; the View still decides where its controls sit (D-040).
                actions={mechanical ? <MechanicalBadge /> : (
                  <RowActions
                    card={card}
                    recordsAs={recordsAs}
                    instruments={instruments}
                    onRecord={() => { onRecord(card) }}
                    onEdit={() => { onEdit(card) }}
                    onDelete={() => { onDelete(card) }}
                    onClosureChange={onClosureChange}
                  />
                )}
                // Only on the rare row whose instant falls on another date than its tab. Ordering
                // and the balance rail are by instant (D-026), so a date nothing shows is a row
                // sorted by a value the reader cannot check — which is how a mis-dated card stayed
                // invisible until it could be seen. Never while a random simulator day is veiled (WRAP-3-LIVE item 00).
                {...(dateVeil === null && filedElsewhere(card.day, card.occurred_at)
                  ? { dateNote: shortDayLabel(instantDateOf(card.occurred_at, card.day)) }
                  : {})}
              />
              {/* Its edit history at its foot, on every kind alike, while the card is open — none for a card never changed (FIELD-1E). */}
              {!folded && edits > 0 && <CardHistory card={card} count={edits} images={images[card.id] ?? []} instruments={instruments} />}
            </li>
          )
        })}
      </ol>
    </>
  )
}
