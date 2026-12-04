import { useState } from 'react'

import { ltr, ltrPlain } from '../../app/locale/isolate.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import { Icon } from '../../design/icons/index.ts'
import { readOpen, SideBox, writeOpen } from '../side-column/index.ts'
import { GUARD_BOX_OPEN_KEY } from './guardFolds.ts'
import { GuardNow, StateMark } from './GuardNow.tsx'
import type en from './locale/en.ts'
import { LIVE_GUARD_WORDS } from './locale/index.ts'
import { shareText, type Rail } from './now/guardNow.ts'
import { useGuardNow } from './now/useGuardNow.ts'
import styles from './GuardNow.module.css'

type GuardWords = Words<typeof en>

/**
 * **«نگهبان ریسک» — the guard's now in the side column, under «سشن‌ها»** (GUARD-BOX-1 §2.2, ruled 2026-11-23 15:33;
 * D-1141): today only, drawn where the column is (both or neither, D-636). Folded, its rail shows the risk left as a
 * share of today's budget in its state's ink — the drawing alone with no budget set, «?» when the risk used cannot be told.
 * Drawn once the guard has said what it is doing; a guard that is off (a test run) has nothing to say here.
 *
 * It displays the guard: nothing here judges, sends, cancels or moves.
 */
export function GuardBox({ accountId, today, currency }: { accountId: string; today: string; currency: string }) {
  const words = useWords(LIVE_GUARD_WORDS)
  const now = useGuardNow({ accountId, today, currency, noInstrument: false })
  const [open, setOpen] = useState(() => readOpen(GUARD_BOX_OPEN_KEY, () => window.localStorage))
  if (now === null || now.word === null) return null
  const toggle = (next: boolean): void => {
    writeOpen(GUARD_BOX_OPEN_KEY, () => window.localStorage, next)
    setOpen(next)
  }
  return (
    <SideBox
      marker="data-guard-box"
      title={words.title}
      closeLabel={words.now.close}
      railLabel={railLabelOf(now.rail, words)}
      railIcon={<Icon name="shieldCheck" size="bar" />}
      railCount={<RailFigure rail={now.rail} words={words} />}
      open={open}
      onToggle={toggle}
    >
      <GuardNow now={now} words={words} host="box" />
    </SideBox>
  )
}

function railLabelOf(rail: Rail, words: GuardWords): string {
  if (rail.shows === 'share') return words.now.rail(ltrPlain(shareText(rail.share)))
  return rail.shows === 'unknown' ? words.now.railUnknown : words.now.railNone
}

/** The rail's figure: «75%» in its state's ink with its mark; «?» in the warning ink; nothing with no budget set. */
export function RailFigure({ rail, words }: { rail: Rail; words: GuardWords }) {
  if (rail.shows === 'none') return null
  const state = rail.shows === 'unknown' ? 'unknown' : rail.state
  return (
    <span className={`${styles.railFigure} ${styles[state]}`} data-guard-rail={state}>
      <StateMark state={state} words={words} />
      {ltr(rail.shows === 'unknown' ? words.now.unknownFigure : shareText(rail.share, ''))}
    </span>
  )
}
