import type { ReactNode } from 'react'

import { formatMinor } from '../../../../shared/money.ts'
import type { Words } from '../../../app/locale/words.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import type { Ceiling, CeilingRead } from '../../plan-build/index.ts'
import { formatPct, formatScaledOrEmpty, HUNDREDTHS_SCALE } from './format.ts'
import type en from './locale/en.ts'
import { RISK_WORDS } from './locale/index.ts'
import styles from './Risk.module.css'

type CeilingWords = Words<typeof en>['ceiling']

/**
 * **The one faint line under a new plan's lots: the ceiling** (SIZE-CEIL-1, D-1255) — the most this plan may risk and which
 * limit makes it so; or why there is no new plan; or why it is not known. When the lots on screen risk more, it says that
 * too. It refuses nothing and nothing that saves reads it. Text only, nothing focusable, in the source labels' look.
 *
 * The percent is of the balance at the broker day's start, as the ceiling is; the boxes' percent is of the balance now.
 */
export function CeilingLine({ read, riskMinor, currency }: {
  readonly read: CeilingRead
  /** What the lots on screen risk to the stop; null while there is nothing to price. */
  readonly riskMinor: number | null
  readonly currency: string
}) {
  const words = useWords(RISK_WORDS).ceiling
  return (
    <p className={styles.ceiling} dir="auto" data-ceiling={read.said ? read.ceiling.state : 'UNKNOWN'}>
      {read.said ? saidText(read.ceiling, read.losses, words, currency) : words.unknown(words.why[read.why])}
      {read.said && isAbove(read.ceiling, riskMinor) && <span data-ceiling-above> · {words.above}</span>}
    </p>
  )
}

const isAbove = ({ state, money_minor }: Ceiling, riskMinor: number | null): boolean =>
  state === 'SIZED' && money_minor !== null && riskMinor !== null && riskMinor > money_minor

function saidText(ceiling: Ceiling, losses: number, words: CeilingWords, currency: string): ReactNode {
  const { symbol, state, money_minor, bp, limit, no_plan, unknown, week_r_hundredths } = ceiling
  if (state === 'UNKNOWN') return words.unknown(words.why[unknown ?? 'NO_READ'])
  const figure = money_minor === null || bp === null || limit === null ? null : { money: `${formatMinor(money_minor)} ${currency}`, pct: formatPct(bp), limit: words.limit[limit] }
  if (state === 'SIZED') return figure === null ? words.unknown(words.why.NO_READ) : words.sized(figure.money, figure.pct, figure.limit)
  if (no_plan === 'DAY_STOP') return words.dayStop(String(losses))
  if (no_plan === 'WEEK_KILL') return words.weekKill(symbol, `${formatScaledOrEmpty(week_r_hundredths, HUNDREDTHS_SCALE)}R`)
  return figure === null ? words.belowMinBare : words.belowMin(figure.money, figure.pct, figure.limit)
}
