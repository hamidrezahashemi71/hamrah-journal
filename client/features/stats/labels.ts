import { VALUE_LABELS } from '../../../shared/card-revisions/labels.ts'
import { MOOD_LABELS } from '../../../shared/day-mood/labels.ts'
import { MoodSchema } from '../../../shared/schemas/day-mood.ts'
import type { Cell, Dimension } from '../../../shared/schemas/stats.ts'
import type { Language } from '../../app/language.ts'
import type { Words } from '../../app/locale/words.ts'
import type statsEn from './locale/en.ts'

/** The session names a `#trade`'s stamps line already says (`STAMP_WORDS.session`). */
export type SessionNames = Readonly<Record<string, string>>

type StatsWords = Words<typeof statsEn>

/**
 * **What a cell is called on the page** (STATS-1A) — its dimension's name and its value, each in words the journal
 * already uses where it has them: an entry type's and an exit's chip words (`VALUE_LABELS`), a mood's (`MOOD_LABELS`),
 * a session's (the stamps line), his setup's own name. A value no list names is shown as the dataset spells it; an
 * empty one is «ثبت نشده». Pure: no hook, so a test reads it.
 */
export function cellValue(cell: Pick<Cell, 'dimension' | 'key'>, words: StatsWords, sessions: SessionNames, language: Language): string {
  const { key } = cell
  if (key === null) return words.key.notSaid
  const own: Record<Dimension, () => string | undefined> = {
    setup: () => key,
    entry_type: () => VALUE_LABELS.entry_type?.[key]?.[language],
    entry_mood: () => {
      const mood = MoodSchema.safeParse(key)
      return mood.success ? MOOD_LABELS[mood.data][language] : undefined
    },
    session: () => sessions[key],
    plan_age: () => bucket(words, key),
    since_loss: () => bucket(words, key),
    trade_no: () => (key === '3+' ? words.key.tradeLater : words.key.tradeNo(key)),
    exit_reason: () => (key === 'MIXED' ? words.key.MIXED : VALUE_LABELS.exit_why?.[key]?.[language]),
    after_peak: () => bucket(words, key),
  }
  return own[cell.dimension]() ?? key
}

const BUCKETS = ['NO_PLAN', 'LT10', '10_60', 'GT60', 'LT15', 'GE15', 'NONE', 'YES', 'NO'] as const

function bucket(words: StatsWords, key: string): string | undefined {
  const known = BUCKETS.find((one) => one === key)
  return known === undefined ? undefined : words.key[known]
}
