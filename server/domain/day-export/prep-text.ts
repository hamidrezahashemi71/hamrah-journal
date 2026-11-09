import { PREP_DAY_FA } from '../../../shared/prep/card-words.ts'
import type { CrossCheck, PrepDayFact } from '../../../shared/prep/rules.ts'

/**
 * **day.md's prep section — the day fact «پرپ انجام شد»** (PREP-1 item 5, D-942). Pure. A day the indicator wrote no
 * prep for has no section: the fact belongs to the days the routine could run on, and a day from before PREP-1 is not
 * a day he skipped it. Recorded, never a gate (SMB7): STATS-1 will set the done days beside the others. One prep per
 * symbol: a day with two (charts of two symbols) names each line's symbol, so neither speaks for the other.
 *
 *   ## Prep (پرپ)
 *
 *   پرپ انجام شد: بله                                  — or: نه — what is missing, in his words
 *   اختلاف محاسبه با اندیکاتور — یکی خطا دارد          — only when SIG-A's row and the indicator's differ
 */
export interface PrepExport {
  readonly symbol: string
  readonly fact: PrepDayFact
  readonly cross: CrossCheck
}

export function prepSection(preps: readonly PrepExport[] | undefined): string[] {
  if (preps === undefined || preps.length === 0) return []
  const lines = preps.flatMap((prep) => {
    const named = preps.length > 1 ? `${prep.symbol}: ` : ''
    const fact = prep.fact.done ? PREP_DAY_FA.done : PREP_DAY_FA.notDone(prep.fact.missing.map((one) => PREP_DAY_FA.missing[one]).join('، '))
    return [`${named}${fact}`, ...(prep.cross.state === 'differ' ? [`${named}${PREP_DAY_FA.differ}`] : [])]
  })
  return [PREP_DAY_FA.heading, '', ...lines, '']
}
