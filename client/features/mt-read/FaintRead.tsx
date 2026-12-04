import { useWords } from '../../app/locale/useWords.ts'
import { Icon } from '../../design/icons/index.ts'
import { MT_READ_WORDS } from './locale/index.ts'
import styles from './MtRead.module.css'
import { useMtRead } from './MtReadScope.tsx'
import { markOf, type ReadMark } from './ReadParts.tsx'

/**
 * **The last read's state, for the faint line's time** (the owner, 2026-12-04, decision 3 of BATCH 5's report; D-1145):
 * «زیر نظر 12:30» wears the same state as «آخرین خواندن از متاتریدر» — read from the page's ONE memory and its ONE timer
 * (`MtReadScope`), never a second timer, never another bound. Null outside a day panel, and while there is nothing to say
 * (the guard off, a past day).
 */
export function useReadMark(): ReadMark | null {
  const mt = useMtRead()
  return mt === null || mt.read.shows === 'none' ? null : markOf(mt.read)
}

/** Not known current: past 20 s, after the page woke and before the next read, or MetaTrader not answering. */
export const notCurrent = (mark: ReadMark | null): boolean => mark === 'stale' || mark === 'silent'

/** Its mark: the last read's own ⚠, named as there — «به‌روز نیست» (FARSI §161 row 41). */
export function NotCurrentMark() {
  const words = useWords(MT_READ_WORDS)
  return <Icon name="warning" size="feed" className={styles.mark} label={words.stale} data-faint-read-mark />
}
