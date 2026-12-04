import type { ReactNode } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { MT_READ_WORDS } from './locale/index.ts'
import styles from './MtRead.module.css'
import { useMtRead } from './MtReadScope.tsx'
import { ChangeText, markOf, ReadNow } from './ReadParts.tsx'

/**
 * **«آخرین خواندن از متاتریدر» — is what he sees current?** (GUARD-BOX-1 §2.6, the week note's item 8, its place ruled
 * 2026-11-26 14:37; D-1143) — a box in the start column, beside the day where the clock will stand (CLOCK-1). Not
 * foldable. Its title faint; the time of the guard's last answered read of MetaTrader prominent, its age beside it,
 * stepping once a second; under it the last thing that changed today, a press to its card — once the day in hand is known
 * to be his (`dayChangeOf`).
 *
 * The source, said honestly: the guard's last ANSWERED read (`status.at`, every 5 s) as this page last read it — never a
 * read of its own. **No press to read again**: none drawn, not a disabled one, until GUARD-READ-1 (Q1 = A).
 * Starting, another account, not bound: the guard's own short words (`quiet`, handed in). The guard off in this process,
 * or not today: nothing drawn. No money anywhere.
 */
export function MtReadBox({ quiet, onGo }: { quiet: ReactNode; onGo: (cardId: string) => void }) {
  const words = useWords(MT_READ_WORDS)
  const mt = useMtRead()
  if (mt === null || mt.read.shows === 'none') return null
  const { read, change } = mt
  return (
    <aside className={styles.box} aria-label={words.title} data-mt-read="box" data-mt-read-state={markOf(read)}>
      <h2 className={styles.title}>{words.title}</h2>
      <p className={styles.now}>{read.shows === 'quiet' ? <span className={styles.quiet}>{quiet}</span> : <ReadNow read={read} words={words} />}</p>
      {change.known && <p><ChangeText lastChange={change.last} words={words} onGo={onGo} /></p>}
    </aside>
  )
}
