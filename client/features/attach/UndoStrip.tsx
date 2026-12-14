import { useEffect, useEffectEvent, useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { undoStripStyles as styles } from '../cards/index.ts'
import { FEED_MOVE_WORDS } from '../feed-move/index.ts'
import { ATTACH_WORDS } from './locale/index.ts'

const TICK_MS = 250

/**
 * **The fifteen seconds after a detach or a move** (LIVE-1 AMENDMENT A; FEED-MOVE-1, D-1184) — one strip for the two, the
 * deletion's look and its window: what was done, the seconds left, «بازگردانی», ×. It owns its clock, so whoever draws it keys it
 * by `endsAt`: a second move starts at fifteen. Nothing is lost when it ends — what was done simply stands.
 */
export function UndoStrip({ of, endsAt, onUndo, onClose }: { of: 'detach' | 'move'; endsAt: number; onUndo: () => void; onClose: () => void }) {
  const words = useWords(ATTACH_WORDS)
  const moveWords = useWords(FEED_MOVE_WORDS)
  const [now, setNow] = useState(() => Date.now())
  const ended = useEffectEvent(onClose)
  useEffect(() => {
    const timer = setInterval(() => {
      const at = Date.now()
      setNow(at)
      if (at >= endsAt) ended()
    }, TICK_MS)
    return () => { clearInterval(timer) }
  }, [endsAt])

  const seconds = Math.max(0, Math.ceil((endsAt - now) / 1000))
  return (
    <div className={styles.strip} {...(of === 'move' ? { 'data-move-strip': true } : { 'data-detach-strip': true })}>
      <p className={styles.text} role="status">{of === 'move' ? moveWords.moved(seconds) : words.detached(seconds)}</p>
      <Button variant="primary" size="sm" onClick={onUndo}>{words.undo}</Button>
      <Button variant="ghost" size="sm" aria-label={words.dismiss} onClick={onClose}>×</Button>
    </div>
  )
}
