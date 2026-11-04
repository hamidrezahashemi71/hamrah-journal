import { useContext, useState } from 'react'

import type { MistakeSuspect } from '../../../../../../shared/mistakes/suspects/index.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { Button, useToast } from '../../../../../design/index.ts'
import { updateCard } from '../../../api.ts'
import { REVIEW_WORDS } from './locale/index.ts'
import { MistakeOffersContext } from './MistakeProposals.tsx'
import styles from './Review.module.css'
import { acceptPatch, pendingOf, readAnswers, withAnswer, writeAnswers } from './suggestionAnswers.ts'
import { evidenceText } from './suggestionText.ts'
import { isHeld } from './tagHolds.ts'

/**
 * **A mistake the journal suggests on a closed `#trade`, in one press** (SMB7-A items 4 and 7a, D-928). The day read
 * derives the suspects from the trade's own stored facts (`shared/mistakes/suspects`); this offers each as a calm row —
 * the tag as a question, «ثبت این اشتباه» the one primary press, «نه» beside it. **Nothing applies a tag but his press**,
 * which is the card's ordinary save with the tag added; either answer is remembered in this browser, so the card never
 * asks again (R3). A press that did not save is a toast, and the row stays (D-818). A press holds the card for every
 * one-press tag until the day's re-read (`tagHolds.ts`), so this and the guard's offer never write over each other.
 *
 * Two layouts, named (rule 12): `folded`, the row a folded card keeps — one line, the question and the two presses;
 * `full`, in the open card, the evidence too.
 */
export type SuggestionLayout = 'folded' | 'full'

export function MistakeSuggestions({ card, layout }: { card: Pick<Card, 'id' | 'mistake_tags' | 'updated_at'>; layout: SuggestionLayout }) {
  const words = useWords(REVIEW_WORDS)
  const { suspects, holds, hold, release, onTagged } = useContext(MistakeOffersContext)
  const [answers, setAnswers] = useState(() => readAnswers(() => window.localStorage))
  const [busy, setBusy] = useState(false)
  const say = useToast()
  const mine = pendingOf(suspects, card.id, answers)
  if (mine.length === 0) return null

  const answered = (suspect: MistakeSuspect): void => {
    const next = withAnswer(answers, card.id, suspect.mistake)
    writeAnswers(() => window.localStorage, next)
    setAnswers(next)
  }
  const accept = async (suspect: MistakeSuspect): Promise<void> => {
    setBusy(true)
    hold(card)
    try {
      await updateCard(card.id, acceptPatch(card, suspect.mistake))
      answered(suspect)
      onTagged()
    } catch {
      release(card.id)
      say({ key: `mistake-suggestion-${card.id}`, tone: 'error', text: words.proposeError })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={styles.suggestions} data-mistake-suggestions={layout}>
      {mine.map((suspect) => (
        <SuggestionLine key={suspect.mistake} suspect={suspect} layout={layout} busy={busy || isHeld(holds, card)}
          onAccept={() => { void accept(suspect) }} onDismiss={() => { answered(suspect) }} />
      ))}
    </div>
  )
}

/** One suggestion's row — what the markup test renders. */
export function SuggestionLine({ suspect, layout, busy, onAccept, onDismiss }: {
  suspect: MistakeSuspect
  layout: SuggestionLayout
  busy: boolean
  onAccept: () => void
  onDismiss: () => void
}) {
  const words = useWords(REVIEW_WORDS)
  return (
    <p className={styles.suggestion} role="group" aria-label={words.suggest.label} data-mistake-suggestion={suspect.mistake}>
      <span className={styles.ask}>{words.suggest.ask(words.mistake[suspect.mistake])}</span>
      {layout === 'full' && <span className={styles.why} dir="auto">{evidenceText(suspect.evidence, words.suggest)}</span>}
      <Button size="sm" variant="primary" disabled={busy} data-suggestion-accept onClick={onAccept}>{words.suggest.accept}</Button>
      <Button size="sm" variant="ghost" disabled={busy} data-suggestion-dismiss onClick={onDismiss}>{words.suggest.dismiss}</Button>
    </p>
  )
}
