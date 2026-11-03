import { useState } from 'react'

import type { Card } from '../../../../shared/schemas/card.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, Dialog } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { deleteDayCards, readDayDeletionCounts } from './api.ts'
import { DELETION_WORDS } from './locale/index.ts'
import type { CardDeletion } from './useCardDeletion.ts'
import { DELETE_WINDOW_MS } from './deletionWindow.ts'
import styles from './DeleteDayCards.module.css'

/**
 * **"Delete all" for the day** (UX-1 item 2, D-363) — small and icon-first in the day's bar, and a confirmation that
 * states the true counts (CLAUDE.md rule 6): the day's live cards, their images, and the cards on other days that would
 * lose a link — read from the server when it opens. Confirmed, the server marks them in one transaction and the cards join this place's one fifteen-second window —
 * the strip, its countdown and its Undo are the single delete's, unchanged. Never another day, never another account:
 * both are in the route and in its `WHERE`.
 */
interface DeleteDayCardsProps {
  accountId: string
  day: string
  /** The day's cards as the page shows them: whether to offer the button, and its count. The dialog reads its own. */
  cards: readonly Card[]
  deletion: CardDeletion
}

export function DeleteDayCards({ accountId, day, cards, deletion }: DeleteDayCardsProps) {
  const words = useWords(DELETION_WORDS).wholeDay
  if (cards.length === 0) return null
  return (
    <>
      <Button variant="ghost" size="sm" data-delete-day aria-label={words.openLabel(cards.length)} title={words.openLabel(cards.length)} onClick={deletion.askDay}>
        <TrashIcon />
        <span className={styles.label}>{words.open}</span>
      </Button>
      {deletion.askingDay && <DeleteDayDialog accountId={accountId} day={day} deletion={deletion} />}
    </>
  )
}

function DeleteDayDialog({ accountId, day, deletion }: Omit<DeleteDayCardsProps, 'cards'>) {
  const words = useWords(DELETION_WORDS).wholeDay
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()
  /**
   * The counts are the server's, read when this opens — not the page's, which may be minutes old — and the confirm
   * sends back exactly the cards counted, so a card written since is never deleted uncounted (rule 6,
   * `data-integrity-reviewer`, UX-1). Until they arrive the confirm stays disabled.
   */
  const counts = useResource((signal) => readDayDeletionCounts(accountId, day, signal), [accountId, day])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirm(ids: readonly string[]): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      const result = await deleteDayCards(accountId, day, ids)
      if ('marked' in result) {
        deletion.deletedDay(result.marked)
        return
      }
      setError(words.changed)
      counts.reload()
      deletion.dayChanged()
    } catch (cause: unknown) {
      setError(errorText(cause, words.error))
    }
    setBusy(false)
  }

  const shown = counts.data
  return (
    <Dialog
      open
      title={words.title(day)}
      label={words.openLabel(shown?.ids.length ?? 0)}
      onClose={deletion.cancelDay}
      footer={
        <>
          <Button variant="secondary" onClick={deletion.cancelDay}>
            {common.delete.keep}
          </Button>
          <Button
            variant="danger"
            disabled={shown === null || shown.ids.length === 0 || busy}
            data-delete-day-confirm
            onClick={() => { if (shown !== null) void confirm(shown.ids) }}
          >
            {busy ? common.delete.deleting : words.confirm(shown?.ids.length ?? 0)}
          </Button>
        </>
      }
    >
      {counts.loading && <p className={styles.line}>{common.delete.counting}</p>}
      {shown !== null && (
        <>
          <p className={styles.line}>{words.body(shown.ids.length, shown.images)}</p>
          {shown.linked_elsewhere > 0 && <p className={styles.line}>{words.linked(shown.linked_elsewhere)}</p>}
          {shown.live_elsewhere > 0 && <p className={styles.line} data-moments-line>{words.moments(shown.live_elsewhere)}</p>}
          <p className={styles.line}>{words.scope}</p>
          <p className={styles.warning}>{words.window(DELETE_WINDOW_MS / 1000)}</p>
        </>
      )}
      {counts.error !== null && (
        <p className={styles.warning} role="alert">
          {common.delete.countError} {counts.error}{' '}
          <Button variant="ghost" size="sm" onClick={counts.reload}>
            {common.tryAgain}
          </Button>
        </p>
      )}
      {error !== null && (
        <p className={styles.warning} role="alert">
          {error}
        </p>
      )}
    </Dialog>
  )
}

/** A bin, drawn in the text's colour. Decorative: the button's name says what it does. */
function TrashIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M6 2h4M3 4h10M4.5 4l.7 9.2a1 1 0 0 0 1 .8h3.6a1 1 0 0 0 1-.8L11.5 4M6.8 6.5v5M9.2 6.5v5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
