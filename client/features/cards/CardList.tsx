import { isCopyable } from '../../../shared/card-kinds/copy.ts'
import { offersReminder } from '../../../shared/card-kinds/reminder.ts'
import { offersPriceAlert } from '../../../shared/card-kinds/price-alert.ts'
import { getCardKind, kindRecordedFrom } from '../../../shared/card-kinds/index.ts'
import type { CardImage } from '../../../shared/schemas/card-image.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { PlanClosure } from '../../../shared/schemas/plan-closure.ts'
import type { CardPlanOffer } from '../../../shared/plan-build/offer.ts'
import type { PlanConditionEvent } from '../../../shared/schemas/plan-condition.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { CardHistory } from '../card-history/CardHistory.tsx'
import { shortDayLabel } from '../journal/month.ts'
import { ClosureLine } from '../plan-closure/ClosureLine.tsx'
import { MissedButton, MissedLine } from '../missed-plan/MissedPlan.tsx'
import { ExecutorLine } from '../plan-executor/ExecutorLine.tsx'
import { usePlanExecutor } from '../plan-executor/PlanExecutorContext.tsx'
import { SendButton } from '../plan-executor/SendButton.tsx'
import { useDateVeil } from '../sim/dateVeil.ts'
import { SweepNote } from '../plan-sweep/SweepNote.tsx'
import { WithdrawButton } from '../plan-closure/WithdrawButton.tsx'
import { LinkPlanButton } from '../plan-link/PlanLink.tsx'
import { usePlanFromCard } from '../live-trade/planFromCard.ts'
import { PlanOfferButtons } from '../plan-build/PlanOfferButtons.tsx'
import { PriceAlertButton } from '../price-alerts/PriceAlertButton.tsx'
import { ReminderButton } from '../reminders/ReminderButton.tsx'
import { StarToggle } from '../tags/StarToggle.tsx'
import { TagChips } from '../tags/TagChips.tsx'
import { TagMenu } from '../tags/TagMenu.tsx'
import { CardActions } from './CardActions.tsx'
import { clickOpensCard } from './cardClick.ts'
import { CopyCardButton } from './copy/CopyCardButton.tsx'
import { RecordButton } from './RecordButton.tsx'
import { CardImages } from './images/CardImages.tsx'
import type { CardFolds } from './fold/useCardFolds.ts'
import type { CardSeed } from './kinds/types.ts'
import { getCardKindUi } from './kinds/index.ts'
import { MistakeProposals } from './kinds/trade/review/MistakeProposals.tsx'
import { ConditionLines } from '../plan-conditions/ConditionLines.tsx'
import { CARDS_WORDS } from './locale/index.ts'
import { filedElsewhere, instantDateOf } from './time.ts'
import styles from './CardList.module.css'
import { MechanicalBadge } from '../sim/player/MechanicalBadge.tsx'
import type { CardListVariant } from '../sim/player/twin.ts'

/**
 * A day's cards, in order.
 *
 * **There is not one card-kind name in this file, and there must never be.** It looks a
 * definition up in the shared registry and a View up in the client registry, and renders
 * whatever comes back. That is the whole acceptance criterion of ARCHITECTURE.md §3 on the
 * client side: adding a fifth kind changes nothing here.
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
  /** The day's plans' rules that fired (SIG-A engine, D-860) — one calm line each on the plan's card. */
  planConditions?: readonly PlanConditionEvent[] | undefined
  /** His cards, or the simulator's player's (SIM-4): «مکانیکی» where his actions would be, nothing of his on them (P5). */
  variant?: CardListVariant | undefined
}

export function CardList({
  cards,
  images,
  balances,
  currency,
  instruments,
  recordable,
  folds,
  onEdit,
  onDelete,
  onRecord,
  closures,
  onClosureChange,
  kept,
  keptHint,
  revisionCounts,
  planOffers,
  planConditions,
  variant = 'own',
}: CardListProps) {
  const mechanical = variant === 'mechanical'
  const foldWords = useWords(CARDS_WORDS).fold
  const onPlan = usePlanFromCard()
  const planExecutor = usePlanExecutor()
  const dateVeil = useDateVeil()

  return (
    <>
      {/* An ordered list, because that is what a day of a journal is: the order carries meaning and
          the count is worth announcing. Each View renders an <article> inside its <li>. */}
      <ol className={styles.list}>
        {cards.map((card) => {
          const definition = getCardKind(card.kind)
          const { View, Summary } = getCardKindUi(card.kind)
          const folded = folds.isFolded(card.id)

          // The one gate on the read side (D-051), the mirror of the one in `CardFormFrame`. It
          // reads a registry field; it still does not know which kinds set it. A kind with images
          // turned off shows none even if rows somehow exist, which is the honest reading of the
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
          const closure = ending === null && !more ? undefined : <>{ending}<SweepNote cardId={card.id} /><ExecutorLine planId={card.id} /><ConditionLines events={fired} /></>
          const edits = revisionCounts?.[card.id] ?? 0

          return (
            <li
              key={card.id}
              // Where the position feed's line goes (FIELD-1G): it scrolls here and flashes the card once.
              data-card-id={card.id}
              className={kept?.has(card.id) === true ? `${styles.item} ${styles.kept}` : styles.item}
              data-filter-kept={kept?.has(card.id) === true ? '' : undefined}
              title={kept?.has(card.id) === true ? keptHint : undefined}
              // A mouse convenience over the Edit button, which stays the keyboard's way in — no role,
              // no tabindex, nothing announced. What it ignores is `clickOpensCard`'s one check.
              onClick={(event) => {
                if (!mechanical && clickOpensCard(event.target, window.getSelection())) onEdit(card)
              }}
            >
              <View
                card={card}
                definition={definition}
                balanceAfterMinor={balances[card.id] ?? null}
                currency={currency}
                instruments={instruments}
                // Built here, placed by the kind — the same threading as `actions` (D-040).
                media={cardImages.length > 0 ? <CardImages images={cardImages} /> : undefined}
                closure={closure}
                // An open plan he saw and did not take (GREEN-3 B) — in its body; its verdict follows from MetaTrader's bars.
                // And «ارسال به متاتریدر» beside it while the account's switch is on (EXEC-1) — a send, never a save.
                offer={!mechanical && recordsAs !== null ? <><MissedButton cardId={card.id} onChanged={onClosureChange} /><SendButton plan={card} /></> : undefined}
                draw={mechanical ? undefined : drawOf(card.id, planOffers?.[card.id], card.account_id, instruments, onPlan)}
                fold={{
                  open: !folded,
                  onOpenChange: (open) => { folds.setFolded(card.id, !open) },
                  // A single scenario's «ساخت #plan» on the folded row too: one press from the idea (PLAN-3, S2).
                  summary: <><Summary card={card} />{closure}{planOffers?.[card.id]?.offer.holds === 'SCENARIO' ? drawOf(card.id, planOffers[card.id], card.account_id, instruments, onPlan) : undefined}</>,
                  label: folded ? foldWords.unfold : foldWords.fold,
                }}
                // His ★, his tags and the «…» that sets them, on every kind — built here, placed by the kind (D-040, D-595).
                marks={mechanical ? undefined : { star: <StarToggle card={card} />, chips: <TagChips cardId={card.id} />, menu: <TagMenu cardId={card.id} /> }}
                // Built here, placed by the kind. The list still names no kind; the View still
                // decides where its controls sit (D-040).
                actions={mechanical ? <MechanicalBadge /> : (
                  <CardActions
                    // «ثبت معامله» stays on the header whenever anything fits; the rest may go to «…» (D-762).
                    {...(recordsAs !== null ? { primary: <RecordButton kind={recordsAs.id} onRecord={() => { onRecord(card) }} /> } : {})}
                    onEdit={() => { onEdit(card) }}
                    onDelete={() => { onDelete(card) }}
                  >
                    {/* An open plan holding no order may be withdrawn; one holding an order is closed by MetaTrader (D-359). */}
                    {recordsAs !== null && card.mt5_ticket === null && <WithdrawButton cardId={card.id} onChanged={onClosureChange} />}
                    {/* A recorded trade one open plan of his fits: one click names it (5L-B-fix) — the actions stay on a folded card. */}
                    <LinkPlanButton card={card} />
                    {/* Words and screenshots can go into another day or account whole; the registry says which kinds (UX-4). */}
                    {isCopyable(card.kind) && <CopyCardButton card={card} />}
                    {/* «هشدار قیمت» from a card that names a level before the price gets there; the registry says which (5L-D). */}
                    {offersPriceAlert(card.kind) && <PriceAlertButton card={card} instruments={instruments} onSet={onClosureChange} />}
                    {/* «یادآور» on a card that can remind him later; the registry says which — a #note (FIELD-1C). */}
                    {offersReminder(card.kind) && <ReminderButton card={card} />}
                    {/* A mistake the guard already measured on this card's position: one click tags it, never anything else (session 6). */}
                    <MistakeProposals card={card} />
                  </CardActions>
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

/**
 * «ساخت #plan» under a saved answer's card (PLAN-3), or under a card holding a scenario he wrote (UX-7 item 8, D-843) —
 * only where the day page can open a seeded plan form.
 */
function drawOf(cardId: string, offer: CardPlanOffer | undefined, accountId: string, instruments: readonly Instrument[], onPlan: ((seed: CardSeed) => void) | undefined) {
  if (offer === undefined || onPlan === undefined) return undefined
  const source = offer.message_id === null ? { card_id: cardId } : { message_id: offer.message_id }
  return <PlanOfferButtons accountId={accountId} source={source} offer={offer.offer} instruments={instruments} onPlan={onPlan} />
}
