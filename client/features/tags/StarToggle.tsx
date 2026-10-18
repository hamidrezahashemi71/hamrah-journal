import { useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { setCardStarred } from './api.ts'
import { useDayTags } from './dayTags.ts'
import { TAG_WORDS } from './locale/index.ts'
import styles from './Tags.module.css'

/**
 * **★ on every card's header** (FIELD-1D, D-594) — one click, no confirm, and not a card edit. Shown the moment it is
 * pressed and then written; a write that fails puts it back and says so in its tooltip. Always drawn, quiet while
 * unstarred (scope-warden: one rule, not a hover-only mode), so a folded card says it too.
 */
export function StarToggle({ card }: { card: Card }) {
  const words = useWords(TAG_WORDS)
  const { changed } = useDayTags()
  // What he pressed, held only while the card still says what it said when he pressed it: the day's re-read then wins.
  const [pressed, setPressed] = useState<{ readonly from: 0 | 1; readonly to: boolean } | null>(null)
  const [failed, setFailed] = useState(false)
  const starred = pressed !== null && pressed.from === card.starred ? pressed.to : card.starred === 1
  const label = failed ? words.starError : starred ? words.unstar : words.star

  async function toggle(): Promise<void> {
    const next = !starred
    setPressed({ from: card.starred, to: next })
    setFailed(false)
    try {
      await setCardStarred(card.id, next)
      changed()
    } catch {
      setPressed(null)
      setFailed(true)
    }
  }

  return (
    <button
      type="button"
      className={styles.star}
      aria-pressed={starred}
      aria-label={label}
      title={label}
      data-card-star={starred ? 'on' : 'off'}
      onClick={() => { void toggle() }}
    >
      <span aria-hidden="true">{starred ? '★' : '☆'}</span>
    </button>
  )
}
