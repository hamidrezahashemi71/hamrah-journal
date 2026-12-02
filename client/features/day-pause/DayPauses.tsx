import { createContext, use, type ReactNode } from 'react'

import { openedDuringPause } from '../../../shared/day-pause/rule.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { DayPause } from '../../../shared/schemas/day-pause.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { readDayPauses } from './api.ts'
import { DAY_PAUSE_WORDS } from './locale/index.ts'
import styles from './DayPause.module.css'

/**
 * **The record shown** (PAUSE-1 §2.8, ruled: "a hand trade opened in a pause wears «در مکث باز شد»"; D-1125). The pauses that meet
 * the day on screen and the days either side (a card's instant may lie past its day) — the day-mood view's `pauses`, read once for
 * the day's cards and again when the day changes — and the one
 * quiet line a #trade wears when it was opened inside one of them and is linked to no plan. Derived at read, never written: a
 * later link to a plan takes it away. A fact, his to judge — never a guard line, never a mistake.
 */
const NONE: readonly DayPause[] = []
const DayPausesContext = createContext<readonly DayPause[]>(NONE)

export function DayPausesScope({ accountId, day, children }: { accountId: string; day: string; children: ReactNode }) {
  const read = useResource<readonly DayPause[]>((signal) => readDayPauses(accountId, day, signal), [accountId, day], { refetch: 'on-day-change' })
  return <DayPausesContext value={read.data ?? NONE}>{children}</DayPausesContext>
}

/** «در مکث باز شد» — on a #trade opened by hand inside a pause; nothing otherwise. */
export function OpenedInPauseLine({ card }: { card: Pick<Card, 'account_id' | 'occurred_at' | 'from_plan_card_id'> }) {
  const words = useWords(DAY_PAUSE_WORDS)
  const pauses = use(DayPausesContext)
  return openedDuringPause(card, pauses) ? <p className={styles.openedInPause} data-opened-in-pause>{words.openedInPause}</p> : null
}

/** For the static test: the line under a given list of pauses, as the scope would hand them. */
export function DayPausesGiven({ pauses, children }: { pauses: readonly DayPause[]; children: ReactNode }) {
  return <DayPausesContext value={pauses}>{children}</DayPausesContext>
}
