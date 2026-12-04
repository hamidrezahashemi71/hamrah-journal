import type { ReactNode } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { MT_READ_WORDS } from './locale/index.ts'
import styles from './MtRead.module.css'
import { useMtRead } from './MtReadScope.tsx'
import { ChangeText, markOf, ReadAgain, ReadNow } from './ReadParts.tsx'

/**
 * **«آخرین خواندن از متاتریدر» — is what he sees current?** (GUARD-BOX-1 §2.6, the week note's item 8, its place ruled
 * 2026-11-26 14:37; D-1143) — a box in the start column, beside the day where the clock will stand (CLOCK-1). Not
 * foldable. Its title faint; the time of the guard's last answered read of MetaTrader prominent, its age beside it,
 * stepping once a second; under it the last thing that changed today, a press to its card — once the day in hand is known
 * to be his (`dayChangeOf`).
 *
 * The source, said honestly: the guard's last ANSWERED read (`status.at`, every 5 s) as this page last read it — never a
 * read of its own. Under the time, «خواندن دوباره» (GUARD-READ-1, Q1 = A; D-1148): a real read of MetaTrader at the guard's
 * next tick, and what came of it — drawn only while there is a read of this account to read again.
 * Starting, another account, not bound: the guard's own short words (`quiet`, handed in). The guard off in this process,
 * or not today: nothing drawn. No money anywhere.
 */
export function MtReadBox({ quiet, onGo }: { quiet: ReactNode; onGo: (cardId: string) => void }) {
  const words = useWords(MT_READ_WORDS)
  const mt = useMtRead()
  if (mt === null || mt.read.shows === 'none') return null
  const { read, change, again } = mt
  return (
    <aside className={styles.box} aria-label={words.title} data-mt-read="box" data-mt-read-state={markOf(read)}>
      <h2 className={styles.title}>{words.title}</h2>
      <p className={styles.now}>{read.shows === 'quiet' ? <span className={styles.quiet}>{quiet}</span> : <ReadNow read={read} words={words} />}</p>
      {again !== null && <p><ReadAgain again={again} words={words} as="button" /></p>}
      {change.known && <p><ChangeText lastChange={change.last} words={words} onGo={onGo} /></p>}
    </aside>
  )
}
