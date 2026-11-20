import { useState, type ReactNode } from 'react'

import { balanceEffectMinor } from '../../../../shared/card-kinds/balance.ts'
import { kindDrawnFrom, kindRecordedFrom, kindSettledBy } from '../../../../shared/card-kinds/index.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, Dialog, useToast } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { shortDayLabel } from '../../journal/month.ts'
import { useDateVeil } from '../../sim/dateVeil.ts'
import { getCardKindUi, useKindName, useKindNoun } from '../kinds/index.ts'
import { clockTime, instantDateOf } from '../time.ts'
import { deleteCardPermanently, readPermanentLoss, readPermanentLossOf, type PermanentLoss } from './api.ts'
import { destroyedOnTheirOwn } from './deletionWindow.ts'
import { DELETION_WORDS } from './locale/index.ts'
import styles from '../DeleteCardDialog.module.css'

/**
 * **Destroying a card that is already deleted** (14g, D-224) — the second of two deliberate acts, and the one that
 * cannot be taken back from inside the app.
 *
 * `DeleteCardDialog`'s standard, with more to say: the true counts, read from the server when this opens, and the
 * confirm button disabled until they arrive. What it states, each only when it is true:
 *
 * - the images, and that their files leave the disk;
 * - the cards recorded from this one — their link is cut by `ON DELETE SET NULL` and the column is write-once, so it
 *   can never be restored. Stated, not refused: he can destroy the trade first if that is what he means;
 * - for a kind that moves the balance, that it will not move — the soft delete already took it out (verified by
 *   `permanent-delete.integration.test.ts`, not assumed);
 * - how many kept backups still hold it — **counted**, because the number can be zero, and then it says so.
 *
 * Quiet on purpose: the friction is the two steps, not red. The confirm button says what it does in words.
 *
 * **It also speaks for a selection** (day 17 §3): given several cards it states the totals across all of them —
 * summed from the same per-card endpoint — so one press destroys what he chose, with the same sentences. 14g §1's
 * rule is untouched: this is still reachable only from the deleted-cards view, and still the second of two acts.
 */
interface PermanentDeleteDialogProps {
  /** One card, or the selection. Never empty. */
  cards: Card[]
  onCancel: () => void
  onDeleted: () => void
  /**
   * Something was destroyed, but not all of it. The list must be re-read even though this dialog stays open, its
   * error a toast: the cards that did go are gone, and rows offering to restore them would be a lie.
   */
  onPartlyDeleted?: () => void
}

export function PermanentDeleteDialog({ cards, onCancel, onDeleted, onPartlyDeleted }: PermanentDeleteDialogProps) {
  const card = cards[0] as Card
  const many = cards.length > 1
  const ids = cards.map((each) => each.id).join(' ')
  const loss = useResource(
    (signal) => (many ? readPermanentLossOf(cards.map((each) => each.id), signal) : readPermanentLoss(card.id, signal)),
    [ids],
  )
  const [deleting, setDeleting] = useState(false)
  const say = useToast()

  const kindLabel = useWords(getCardKindUi(card.kind).words).label
  const nameOf = useKindName()
  const words = useWords(DELETION_WORDS).permanent
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()
  // A random SIM day names no date while it is played (§86) — the clock alone. The backups' line keeps its date: that is
  // when a backup was taken, not the day being played.
  const veiled = useDateVeil() !== null

  /**
   * One card at a time, each on its own terms: a card that refuses does not spare the rest, which he also chose.
   * The first refusal is what the toast reports (D-818) — the dialog stays open, so nothing is lost silently.
   */
  async function handleDelete(): Promise<void> {
    setDeleting(true)
    let failure: unknown = null
    let destroyed = 0
    for (const each of destroyedOnTheirOwn(cards)) {
      try {
        await deleteCardPermanently(each.id)
        destroyed += 1
      } catch (cause: unknown) {
        failure ??= cause
      }
    }
    if (failure === null) {
      onDeleted()
      return
    }
    if (destroyed > 0) onPartlyDeleted?.()
    say({ key: 'card-destroy', tone: 'error', text: errorText(failure, words.error) })
    setDeleting(false)
  }

  return (
    <Dialog
      open
      title={many ? words.manyTitle(cards.length) : words.title(kindLabel)}
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {common.delete.keep}
          </Button>
          <Button variant="danger" disabled={loss.data === null || deleting} onClick={() => void handleDelete()}>
            {deleting ? common.delete.deleting : words.confirm}
          </Button>
        </>
      }
    >
      {cards.map((each) => (
        <p className={styles.subject} key={each.id}>
          <span className={styles.hashtag}>
            <bdi dir="auto">{nameOf(each.kind)}</bdi>
          </span>
          <span className={`${styles.time} tabular`}>{clockTime(each.occurred_at)}</span>
          {!veiled && <span className={styles.day}>{each.day}</span>}
        </p>
      ))}

      {!many && card.body !== '' && (
        <p className={styles.body} dir="auto">
          {card.body}
        </p>
      )}

      {loss.loading && <p className={styles.line}>{common.delete.counting}</p>}
      {loss.data !== null && <LossLines loss={loss.data} cards={cards} />}

      {loss.error !== null && (
        <p className={styles.warning} role="alert">
          {common.delete.countError} {loss.error}{' '}
          <Button variant="ghost" size="sm" onClick={loss.reload}>
            {common.tryAgain}
          </Button>
        </p>
      )}
    </Dialog>
  )
}

/**
 * "15 Sep at 08:00" off the instant's own digits (D-041), in the words of the language — and the raw string, never a
 * hole, if it does not read. The same shape as the backup panel's `takenAtLabel`, which lives in another feature.
 */
function takenOn(createdAt: string, say: (day: string, clock: string) => ReactNode): ReactNode {
  const day = shortDayLabel(instantDateOf(createdAt, ''))
  const clock = clockTime(createdAt)
  return day === '' || clock === '--:--' ? createdAt : say(day, clock)
}

function LossLines({ loss, cards }: { loss: PermanentLoss; cards: Card[] }) {
  const words = useWords(DELETION_WORDS).permanent
  // Inside a sentence the kind is a noun, counted (his §137 Q4): "2 plans were drawn from this analysis".
  const nounOf = useKindNoun()
  const card = cards[0] as Card
  const many = cards.length > 1
  const from = nounOf(card.kind)
  // The kind recorded *from* this one, or drawn from it (0030: a plan, from an analysis) — the registry's answer, never
  // named here (ARCHITECTURE.md §3). One card is pointed at through one of the two, and the count holds both.
  const recorded = kindRecordedFrom(card.kind)
  const linkedKind = recorded ?? kindDrawnFrom(card.kind)
  const linked = linkedKind === null ? null : (count: number): string => nounOf(linkedKind.id, count)
  // "Recorded from" and "drawn from" are two sentences (§56, question 6); which link it is, is the registry's answer.
  const linkedLine = recorded === null ? words.drawn : words.linked
  // The kind that settles this one — a trade's results (23B-1d) — the registry's answer too.
  const settlingKind = kindSettledBy(card.kind)
  const settling = settlingKind === null ? null : nounOf(settlingKind.id)
  const { holding, kept, oldest } = loss.backups
  // Across a selection the kinds differ, so the sentences that name a kind are replaced by ones that count.
  const linksLost = loss.linked.live + loss.linked.deleted
  const settlesLost = loss.settled.live + loss.settled.deleted
  // What the card was worth to the balance, by the balance's own function: a #trade with no cost recorded moved nothing.
  const movesBalance = cards.some((each) => balanceEffectMinor(each) !== null)

  return (
    <>
      <p className={styles.line}>{many ? words.manyImages(cards.length, loss.images) : words.images(loss.images)}</p>
      {many
        ? (
            <>
              {linksLost > 0 && <p className={styles.line}>{words.manyLinked(linksLost)}</p>}
              {settlesLost > 0 && <p className={styles.line} data-settled-line>{words.manySettled(settlesLost)}</p>}
            </>
          )
        : (
            <>
              {linked !== null && loss.linked.live > 0 && <p className={styles.line}>{linkedLine(loss.linked.live, linked(loss.linked.live), from)}</p>}
              {linked !== null && loss.linked.deleted > 0 && (
                <p className={styles.line}>{words.linkedDeleted(loss.linked.deleted, linked(loss.linked.deleted))}</p>
              )}
              {settling !== null && loss.settled.live > 0 && (
                <p className={styles.line} data-settled-line>{words.settledBy(loss.settled.live, settling, from)}</p>
              )}
              {settling !== null && loss.settled.deleted > 0 && (
                <p className={styles.line}>{words.settledByDeleted(loss.settled.deleted)}</p>
              )}
            </>
          )}
      {loss.reminders > 0 && <p className={styles.line} data-reminders-line>{words.reminders(loss.reminders)}</p>}
      {loss.moments > 0 && <p className={styles.line} data-moments-line>{words.moments(loss.moments)}</p>}
      {movesBalance && <p className={styles.line}>{words.balance}</p>}
      <p className={styles.line} data-backups-line>
        {oldest === null
          ? (many ? words.manyBackupsNone : words.backupsNone)
          : many
            ? words.manyBackupsHold(holding, kept, takenOn(oldest, words.takenAt))
            : words.backupsHold(holding, kept, takenOn(oldest, words.takenAt))}
      </p>
    </>
  )
}
