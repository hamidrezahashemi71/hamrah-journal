import { useState } from 'react'

import type { ShownTip } from '../../../shared/tips/wire.ts'
import type { ReadableStorage, WritableStorage } from '../../app/language.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { SideBox } from '../side-column/SideBox.tsx'
import { TIPS_WORDS } from './locale/index.ts'
import styles from './Tips.module.css'

/**
 * **The day's useful tips, beside its cards** (SMB7 item 3; the owner's ruling: "liked tips of the day are collected and
 * shown on the main journal page beside the trade card … quiet and small") — a box of the side column, today only,
 * folded or open as he left it. Its tips are the day's look (`TipsProvider`), handed in by `DaySideColumn`, so a drawn
 * column asks for nothing a narrow window does not (D-857). SMB7 item 4's mistakes icon does not exist yet; when it is
 * built beside the trade card, this box moves under it (D-row).
 */
const STORAGE_KEY = 'hamrah.likedTips'

function readOpen(storage: () => ReadableStorage): boolean {
  try {
    return storage().getItem(STORAGE_KEY) !== 'folded'
  } catch {
    return true
  }
}

function writeOpen(storage: () => WritableStorage, open: boolean): void {
  try {
    storage().setItem(STORAGE_KEY, open ? 'open' : 'folded')
  } catch {
    // The browser refused: the box still opens or folds, and is open again on the next load.
  }
}

/** The day's tips he marked useful, in the order shown — what the box lists and its rail counts. */
export const likedOf = (tips: readonly ShownTip[]): ShownTip[] => tips.filter((tip) => tip.response === 'USEFUL')

export function LikedTipsBox({ tips }: { tips: readonly ShownTip[] }) {
  const words = useWords(TIPS_WORDS).liked
  const [open, setOpen] = useState(() => readOpen(() => window.localStorage))
  const liked = likedOf(tips)
  return (
    <SideBox marker="data-liked-tips" title={words.title} closeLabel={words.close} railLabel={words.rail} open={open}
      onToggle={(next) => { writeOpen(() => window.localStorage, next); setOpen(next) }}
      railCount={liked.length > 0 ? <span className="tabular">{liked.length}</span> : null}
      railIcon={<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 11v9H4v-9h3Z" /><path d="M7 11l4-7a2 2 0 0 1 3 2l-1 4h5a2 2 0 0 1 2 2.3l-1.2 6a2 2 0 0 1-2 1.7H7" /></svg>}>
      <LikedList tips={tips} />
    </SideBox>
  )
}

/** The box's body — what `tips-render.test.ts` renders: of the day's tips, the liked ones in order, or what to do. */
export function LikedList({ tips }: { tips: readonly ShownTip[] }) {
  const words = useWords(TIPS_WORDS).liked
  const liked = likedOf(tips)
  if (liked.length === 0) return <p className={styles.note} data-liked-tips-empty>{words.empty}</p>
  return (
    <ul className={styles.liked} data-liked-tips-list>
      {liked.map((tip) => (
        <li key={tip.impression_id} className={styles.likedRow} data-liked-tip={tip.impression_id}>
          <span dir="auto">{tip.text_fa}</span> <bdi className={styles.note} dir="auto">— {tip.mentor}</bdi>
        </li>
      ))}
    </ul>
  )
}
