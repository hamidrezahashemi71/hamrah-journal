import { useWords } from '../../app/locale/useWords.ts'
import type { ReadState } from './freshness.ts'
import type { DayChange } from './lastChange.ts'
import { MT_READ_WORDS } from './locale/index.ts'
import styles from './MtRead.module.css'
import { useMtRead } from './MtReadScope.tsx'
import { ChangeText, markOf, ReadNow } from './ReadParts.tsx'

/**
 * **The last read from MetaTrader as one line** (GUARD-BOX-1 §2.6; D-1143) — the guard's now draws it last wherever the
 * start column is not drawn: in the side box, in the faint line's disclosure and in its tooltip. The same read, the same
 * memory, the same states as the box (`MtReadScope`); its last change is text here, not a press. While the guard is
 * starting, waiting or on another account the now's own sentence says so, and this line draws nothing.
 *
 * Outside a day panel there is no read, and nothing is asked of the page — not even its words: the now is drawn there too.
 */
export function MtReadLine() {
  const mt = useMtRead()
  if (mt === null || mt.read.shows === 'none' || mt.read.shows === 'quiet') return null
  return <Line read={mt.read} change={mt.change} />
}

function Line({ read, change }: { read: Exclude<ReadState, { shows: 'none' | 'quiet' }>; change: DayChange }) {
  const words = useWords(MT_READ_WORDS)
  return (
    <p className={styles.line} data-mt-read="line" data-mt-read-state={markOf(read)}>
      <span className={styles.faint}>{words.title}</span>{' '}
      <span className={styles.pair}><ReadNow read={read} words={words} /></span>
      {change.known && <>{' '}<span className={styles.pair}><ChangeText lastChange={change.last} words={words} /></span></>}
    </p>
  )
}
