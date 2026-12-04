import { ltr } from '../../app/locale/isolate.ts'
import type { Words } from '../../app/locale/words.ts'
import { Icon } from '../../design/icons/index.ts'
import { clockTimeSeconds } from '../cards/index.ts'
import { feedNumber } from '../position-feed/index.ts'
import { ageParts, type ReadState } from './freshness.ts'
import type { LastChange } from './lastChange.ts'
import type en from './locale/en.ts'
import styles from './MtRead.module.css'
import type { Again, PressSays } from './readAgain.ts'

export type ReadWords = Words<typeof en>

/** What the box and the line are marked with: the specs and the hand tests read it. */
export type ReadMark = 'fresh' | 'stale' | 'silent' | 'quiet'

export function markOf(read: Exclude<ReadState, { shows: 'none' }>): ReadMark {
  if (read.shows === 'read') return read.fresh ? 'fresh' : 'stale'
  return read.shows
}

/**
 * **The read's time and its age, or the silence** (GUARD-BOX-1 §2.6; D-1143) — one drawing for the box and the line.
 * Fresh: the time prominent in the ordinary ink, its age faint beside it. Stale (past 20 s, or not seen since the page
 * woke): the time and the age in the warning ink with ⚠, named — never the fresh ink over a read not known current.
 * Silent: «متاتریدر جواب نمی‌دهد» in the warning ink, the last answer this visit saw faint after it.
 */
export function ReadNow({ read, words }: { read: Exclude<ReadState, { shows: 'none' | 'quiet' }>; words: ReadWords }) {
  if (read.shows === 'silent') {
    return (
      <>
        <span className={styles.silent} data-mt-read-silent>{words.silent}</span>
        {read.lastAnswerAt !== null && <>{' '}<span className={styles.faint} data-mt-read-last-answer>{words.lastAnswer(clockTimeSeconds(read.lastAnswerAt))}</span></>}
      </>
    )
  }
  const ink = read.fresh ? styles.fresh : styles.stale
  return (
    <>
      <span className={`${styles.time} ${ink}`} data-mt-read-time>
        {!read.fresh && <Icon name="warning" size="feed" className={styles.mark} label={words.stale} data-mt-read-mark />}
        {ltr(clockTimeSeconds(read.at))}
      </span>
      {read.ageMs !== null && <>{' '}<span className={read.fresh ? styles.faint : ink} data-mt-read-age>{ageText(read.ageMs, words)}</span></>}
    </>
  )
}

function ageText(ageMs: number, words: ReadWords) {
  const age = ageParts(ageMs)
  return age.unit === 's' ? words.ago(String(age.value)) : words.agoMin(String(age.value))
}

/**
 * **«خواندن دوباره»** (GUARD-READ-1 G2, D-1148): the press — a quiet one, ↻ and its words, the tooltip saying what it reads —
 * and what it says beside it: «در حال خواندن…», «خوانده شد 15:26:07» (the read's own moment), «هنوز خوانده نشد» in the
 * warning rust. Never disabled. `as`: a button where it can be reached; its words alone where it cannot (the tooltip).
 */
export function ReadAgain({ again, words, as }: { again: Again; words: ReadWords; as: 'button' | 'text' }) {
  const said = saidOf(again.says, words)
  if (as === 'text' && said === null) return null
  return (
    <span className={styles.again} data-mt-read-again={again.says.says}>
      {as === 'button' && (
        <button type="button" className={`${styles.change} ${styles.press} ${styles.againPress}`} title={words.again.hint} onClick={again.press}>
          <Icon name="reload" size="feed" className={styles.mark} />{words.again.press}
        </button>
      )}
      {said !== null && <span className={again.says.says === 'notRead' ? styles.stale : styles.change} data-mt-read-said>{said}</span>}
    </span>
  )
}

function saidOf(says: PressSays, words: ReadWords) {
  if (says.says === 'reading') return words.again.reading
  if (says.says === 'read') return words.again.read(clockTimeSeconds(says.at))
  return says.says === 'notRead' ? words.again.notRead : null
}

/** «آخرین تغییر 14:22 · #03 پر شد», or «امروز تغییری نبوده»; with `onGo`, a press to the event's card, as the feed's lines. */
export function ChangeText({ lastChange, words, onGo }: { lastChange: LastChange | null; words: ReadWords; onGo?: (cardId: string) => void }) {
  if (lastChange === null) return <span className={styles.change} title={words.lastChangeHint} data-mt-read-change="none">{words.noChange}</span>
  const text = words.lastChange(lastChange.time, feedNumber(lastChange.number), words.what[lastChange.what])
  if (onGo === undefined) return <span className={styles.change} title={words.lastChangeHint} data-mt-read-change={lastChange.what}>{text}</span>
  return (
    <button type="button" className={`${styles.change} ${styles.press}`} title={words.lastChangeHint} data-mt-read-change={lastChange.what} onClick={() => { onGo(lastChange.cardId) }}>
      {text}
    </button>
  )
}
