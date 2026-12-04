import { useWords } from '../../app/locale/useWords.ts'
import type { ReadState } from './freshness.ts'
import type { DayChange } from './lastChange.ts'
import { MT_READ_WORDS } from './locale/index.ts'
import styles from './MtRead.module.css'
import { useMtRead } from './MtReadScope.tsx'
import type { Again } from './readAgain.ts'
import { ChangeText, markOf, ReadAgain, ReadNow } from './ReadParts.tsx'

/**
 * **The last read from MetaTrader as one line** (GUARD-BOX-1 §2.6; D-1143) — the guard's now draws it last wherever the
 * start column is not drawn: in the side box, in the faint line's disclosure and in its tooltip. The same read, the same
 * memory, the same states as the box (`MtReadScope`); its last change is text here, not a press. While the guard is
 * starting, waiting or on another account the now's own sentence says so, and this line draws nothing.
 *
 * Outside a day panel there is no read, and nothing is asked of the page — not even its words: the now is drawn there too.
 *
 * «خواندن دوباره» after the time (D-1148): `press` says how — a button where the line can be reached (the side box, the
 * faint line's disclosure); its words alone in the faint line's tooltip, where a button could not be pressed.
 */
export function MtReadLine({ press }: { press: 'button' | 'text' }) {
  const mt = useMtRead()
  if (mt === null || mt.read.shows === 'none' || mt.read.shows === 'quiet') return null
  return <Line read={mt.read} change={mt.change} again={mt.again} press={press} />
}

function Line({ read, change, again, press }: { read: Exclude<ReadState, { shows: 'none' | 'quiet' }>; change: DayChange; again: Again | null; press: 'button' | 'text' }) {
  const words = useWords(MT_READ_WORDS)
  return (
    <p className={styles.line} data-mt-read="line" data-mt-read-state={markOf(read)}>
      <span className={styles.faint}>{words.title}</span>{' '}
      <span className={styles.pair}><ReadNow read={read} words={words} /></span>
      {again !== null && <>{' '}<ReadAgain again={again} words={words} as={press} /></>}
      {change.known && <>{' '}<span className={styles.pair}><ChangeText lastChange={change.last} words={words} /></span></>}
    </p>
  )
}
