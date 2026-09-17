import { useEffect, useEffectEvent, useState } from 'react'

import { getCardKind } from '../../../../shared/card-kinds/index.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { Button } from '../../../design/index.ts'
import { clockTime } from '../time.ts'
import { restoreCard } from './api.ts'
import { DELETION_WORDS } from './locale/index.ts'
import styles from './UndoDeleteStrip.module.css'

/**
 * How long the strip waits, counted only while nobody is pointing at it or focused in it — not a toast that vanishes
 * while he is still reading the dialog he just closed (14e §3).
 */
export const STRIP_MS = 20_000

/**
 * **The card just deleted, offered back** (14e §3, D-218). Rendered with `key={card.id}`, so a second delete starts
 * its own timer. A failed restore keeps the strip up, says so, and stops the timer: the offer is not withdrawn while
 * it is failing.
 */
export function UndoDeleteStrip({ card, onRestored, onDismiss }: { card: Card; onRestored: () => void; onDismiss: () => void }) {
  const words = useWords(DELETION_WORDS).strip
  const errorText = useErrorText()
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const expire = useEffectEvent(onDismiss)
  const waiting = !hovered && !focused && !restoring && error === null
  useEffect(() => {
    if (!waiting) return
    const timer = window.setTimeout(() => { expire() }, STRIP_MS)
    return () => { window.clearTimeout(timer) }
  }, [waiting])

  async function restore(): Promise<void> {
    setRestoring(true)
    setError(null)
    try {
      await restoreCard(card.id)
      onRestored()
    } catch (cause: unknown) {
      setError(errorText(cause, words.error))
      setRestoring(false)
    }
  }

  return (
    <div
      className={styles.strip}
      data-undo-strip
      onMouseEnter={() => { setHovered(true) }}
      onMouseLeave={() => { setHovered(false) }}
      onFocus={() => { setFocused(true) }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
      }}
    >
      <p className={styles.text} role="status">
        {words.deleted(getCardKind(card.kind).hashtag, clockTime(card.occurred_at))}
      </p>
      <Button variant="primary" size="sm" disabled={restoring} onClick={() => void restore()}>
        {restoring ? words.restoring : words.restore}
      </Button>
      <Button variant="ghost" size="sm" aria-label={words.dismiss} onClick={onDismiss}>
        ×
      </Button>
      {error !== null && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
