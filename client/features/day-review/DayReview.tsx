import { useState } from 'react'

import type { DayReviewAnswers, DayReviewView, ExportAnswer, ReviewRefusal } from '../../../shared/schemas/day-review.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, CardShell, Money, useToast } from '../../design/index.ts'
import { clockTime } from '../cards/time.ts'
import { previewDayReview, readDayReview, ReviewGateClosed, saveDayReview, saveReviewAnswers, snapshotAgain } from './api.ts'
import { textsOfDraft } from './draftForm.ts'
import { DraftProposals } from './DraftProposals.tsx'
import { DAY_REVIEW_WORDS } from './locale/index.ts'
import { ExportForAi } from './ExportForAi.tsx'
import { textsOf } from './reviewDraft.ts'
import { ReviewFacts } from './ReviewFacts.tsx'
import { ReviewForm } from './ReviewForm.tsx'
import { NoInstrumentLine, useNoInstrument } from '../terminal/checklist/NoInstrument.tsx'
import styles from './DayReview.module.css'
import { PromoteAnswer } from '../lessons/Promote.tsx'
import { ReviewTipSlot } from '../tips/ReviewTips.tsx'

/**
 * Not a card kind — a review has tables of its own (0031) — but it wears the card's shell: a name and a quiet accent.
 * Its name is the form's own legend («مرور روز»), no «#review» (UX-11 item 5, D-1040).
 */
const REVIEW_ACCENT = 'kind-balance'

interface DayReviewProps {
  accountId: string
  day: string
  today: string
  currency: string
  /** Changes whenever the day's cards do, so "changed after review" is asked again after every edit. */
  cardsStamp: string
  /** A card of the day was changed from here — «اعمال» on one of Claude's proposals (AI-1C): the day re-reads. */
  onCardsChanged: () => void
}

/**
 * **The day's `#review`** (DAY-REVIEW-1, D-541) — after the day's cards, outside their list: it is not one of them.
 *
 * - **A saved review** shows his answers, the frozen facts, and — when a card of the day was edited since — «تغییر بعد
 *   از مرور» with one press to take the snapshot again. The older snapshot is kept.
 * - **No review yet**: offered only for a closed broker day that is reconciled. The server judges that, here and again
 *   on the save; this component only shows the answer — the button, or the reason. Nothing is written until he saves.
 * - A day still to come shows nothing at all.
 */
export function DayReview({ accountId, day, today, currency, cardsStamp, onCardsChanged }: DayReviewProps) {
  const view = useResource((signal) => readDayReview(accountId, day, signal), [accountId, day, cardsStamp])
  // What a write answered is newer than the read it followed — and only than that one: the next read replaces it.
  const [saved, setSaved] = useState<{ after: DayReviewView | null; view: DayReviewView } | null>(null)
  /** What the export that follows a save answered — kept apart from the view, which the next read replaces. */
  const [exported, setExported] = useState<ExportAnswer | undefined>(undefined)
  if (day > today) return null

  const shown = saved !== null && saved.after === view.data ? saved.view : view.data
  if (shown === null) return null
  const settle = (next: DayReviewView & { export?: ExportAnswer }): void => {
    setSaved({ after: view.data, view: next })
    if (next.export !== undefined) setExported(next.export)
    view.reload()
  }

  return (
    <>
      {shown.review === null
        ? <NotReviewed accountId={accountId} day={day} currency={currency} view={shown} onSaved={settle} onCardsChanged={onCardsChanged} />
        : <Reviewed accountId={accountId} day={day} currency={currency} view={shown} onSaved={settle} />}
      <ExportForAi accountId={accountId} day={day} after={exported} />
    </>
  )
}

interface PartProps {
  accountId: string
  day: string
  currency: string
  view: DayReviewView
  onSaved: (view: DayReviewView & { export?: ExportAnswer }) => void
}

function Refusal({ refusal, currency }: { refusal: ReviewRefusal; currency: string }) {
  const words = useWords(DAY_REVIEW_WORDS).refused
  return (
    <p className={styles.quiet} data-review-refused={refusal.reason}>
      {refusal.reason === 'not-reconciled' ? words['not-reconciled'](<Money minor={Math.abs(refusal.difference_minor)} currency={currency} />) : words[refusal.reason]}
    </p>
  )
}

function NotReviewed({ accountId, day, currency, view, onSaved, onCardsChanged }: PartProps & { onCardsChanged: () => void }) {
  const words = useWords(DAY_REVIEW_WORDS)
  const [open, setOpen] = useState(false)
  const [closedBy, setClosedBy] = useState<ReviewRefusal | null>(null)
  // MetaTrader is read only for a day the journal's own clock says is over; otherwise the reason is already known.
  const ended = view.ended === true
  const preview = useResource((signal) => (ended ? previewDayReview(accountId, day, signal) : Promise.resolve(null)), [accountId, day, ended ? 1 : 0])
  const noInstrument = useNoInstrument()

  // TERM-1 item 4: a clock never measured because the account has no symbol — the cause, said as one line.
  if (!ended && view.ended === null && noInstrument) return <NoInstrumentLine place="review" />
  if (!ended) return <Refusal refusal={{ reason: view.ended === null ? 'clock-unknown' : 'day-not-ended' }} currency={currency} />
  const refusal = closedBy ?? (preview.data !== null && !preview.data.offered ? preview.data.refusal : null)
  if (refusal !== null) return <Refusal refusal={refusal} currency={currency} />
  if (preview.data === null || !preview.data.offered) return null

  const save = async (answers: DayReviewAnswers): Promise<void> => {
    try {
      onSaved(await saveDayReview(accountId, day, answers))
    } catch (cause: unknown) {
      // The gate closed between the preview and the save: the reason replaces the form, and the draft is kept.
      if (cause instanceof ReviewGateClosed) setClosedBy(cause.refusal)
      throw cause
    }
  }

  if (!open) {
    return (
      <div className={styles.offer}>
        <Button variant="secondary" data-review-offer onClick={() => { setOpen(true) }}>{words.offer}</Button>
      </div>
    )
  }
  return (
    <ReviewForm
      accountId={accountId} day={day} opened={textsOfDraft(view.draft)} draft={view.draft} submitLabel={words.form.save} onSave={save} onCancel={() => { setOpen(false) }}
      below={view.draft !== null && <DraftProposals draft={view.draft} onApplied={onCardsChanged} />}
    >
      {view.draft !== null && <p className={styles.quiet} data-review-draft>{words.draft.title(clockTime(view.draft.made_at))}</p>}
      <ReviewFacts facts={preview.data.facts} currency={currency} />
      {view.previous_tomorrow !== null && (
        <p className={styles.quiet} data-review-previous>{words.form.previous(view.previous_tomorrow.day, <bdi dir="auto">{view.previous_tomorrow.text}</bdi>)}</p>
      )}
    </ReviewForm>
  )
}

function Reviewed({ accountId, day, currency, view, onSaved }: PartProps) {
  const words = useWords(DAY_REVIEW_WORDS)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [closedBy, setClosedBy] = useState<ReviewRefusal | null>(null)
  const say = useToast()
  const { review, snapshot } = view
  if (review === null) return null

  const again = async (): Promise<void> => {
    setBusy(true)
    setClosedBy(null)
    try {
      onSaved(await snapshotAgain(accountId, day))
    } catch (cause: unknown) {
      // A closed gate says why in place; any other failure was dropped until DS-2 item 00 (D-823).
      if (cause instanceof ReviewGateClosed) setClosedBy(cause.refusal)
      else say({ key: 'day-review-again', tone: 'error', text: words.saved.againFailed })
    } finally {
      setBusy(false)
    }
  }
  const answer = (text: string) => (text === '' ? '—' : <bdi dir="auto">{text}</bdi>)

  return (
    <div className={styles.block} data-day-review={day}>
      <CardShell
        kind={{ id: 'REVIEW', name: words.form.legend, accent: REVIEW_ACCENT }}
        time={clockTime(review.updated_at)}
        dateTime={review.updated_at}
        meta={review.discipline === null ? undefined : words.saved.rating(review.discipline)}
        actions={!editing && <Button variant="ghost" size="sm" onClick={() => { setEditing(true) }}>{words.form.edit}</Button>}
      >
        {view.changed_after_review && (
          <p className={styles.changed} role="status" data-review-changed>
            <span>{words.saved.changed}</span>
            <Button variant="secondary" size="sm" disabled={busy} data-review-again onClick={() => { void again() }}>{words.saved.again}</Button>
          </p>
        )}
        {closedBy !== null && <Refusal refusal={closedBy} currency={currency} />}
        {editing ? (
          <ReviewForm
            accountId={accountId} day={day} opened={textsOf(review)} draft={view.draft} submitLabel={words.form.saveAnswers}
            onSave={async (answers) => { onSaved(await saveReviewAnswers(accountId, day, answers)); setEditing(false) }}
            onCancel={() => { setEditing(false) }}
          />
        ) : (
          <dl className={styles.answers}>
            {(['best', 'mistake', 'tomorrow'] as const).map((field) => (
              <div key={field} className={styles.answer}><dt>{words.form[field]}</dt><dd data-review-answer={field}>{answer(review[field])}</dd><PromoteAnswer text={review[field]} day={day} /></div>
            ))}
          </dl>
        )}
        <ReviewTipSlot accountId={accountId} day={day} />{/* GREEN_DAY_CLOSE's tip, from the day's frozen facts (MENTOR-1B) */}
        {snapshot !== null && (
          <details className={styles.details}>
            <summary>{words.saved.facts}{view.snapshots_n > 1 && <> · {words.saved.snapshots(view.snapshots_n)}</>}</summary>
            <ReviewFacts facts={snapshot.facts} currency={currency} />
          </details>
        )}
      </CardShell>
    </div>
  )
}
