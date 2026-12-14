import { BREAKOUT_BUCKETS, type BreakoutDimension } from '../../../shared/breakout/buckets.ts'
import { VALUE_LABELS } from '../../../shared/card-revisions/labels.ts'
import { formatScaled } from '../../../shared/price.ts'
import { MOOD_LABELS } from '../../../shared/day-mood/labels.ts'
import { MoodSchema } from '../../../shared/schemas/day-mood.ts'
import { AFTER_CLOSE, type Cell, type Dimension } from '../../../shared/schemas/stats.ts'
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
    setup: () => (key === AFTER_CLOSE ? words.key.AFTER_CLOSE : key), // D-1188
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
    order_type: () => VALUE_LABELS.order_type?.[key]?.[language], // the card's own word (GREEN-4)
  }
  return own[cell.dimension]() ?? key
}

const BUCKETS = ['NO_PLAN', 'LT10', '10_60', 'GT60', 'LT15', 'GE15', 'NONE', 'YES', 'NO'] as const

function bucket(words: StatsWords, key: string): string | undefined {
  const known = BUCKETS.find((one) => one === key)
  return known === undefined ? undefined : words.key[known]
}

/** BRK-1's own words for an approach and a session (§104) — the breakout line's. */
export interface BreakoutNames {
  readonly approach: Readonly<Record<string, string>>
  readonly session: Readonly<Record<string, string>>
}

const atr = (bp: number): string => formatScaled(Math.trunc(bp / 100), 100)
const { compressionBp, roomEdgeHundredths, newsMinutes } = BREAKOUT_BUCKETS

/**
 * **What a breakout bucket is called** (STATS-1B, BRK-3 A) — its edges read from `BREAKOUT_BUCKETS`, the definitions the
 * report buckets by, so the words cannot say a different edge from the figure; approach and session in BRK-1's words.
 * Null — BRK-1 could not read the figure — is «نامعلوم». Pure: no hook.
 */
export function bucketLabel(dimension: BreakoutDimension, key: string | null, words: StatsWords, names: BreakoutNames): string {
  if (key === null) return words.breakouts.key.unknown
  const { key: say } = words.breakouts
  const room = `${formatScaled(roomEdgeHundredths, 100)}R`
  const of = (named: Readonly<Record<string, string>>): string | undefined => named[key]
  const own: Record<BreakoutDimension, () => string | undefined> = {
    compression: () => of({ TIGHT: say.TIGHT(atr(compressionBp.tightBelow)), MID: say.MID(atr(compressionBp.tightBelow), atr(compressionBp.looseAbove)), LOOSE: say.LOOSE(atr(compressionBp.looseAbove)) }),
    touches: () => say.touches(key),
    approach: () => of(names.approach),
    session: () => of(names.session),
    room: () => of({ SHORT: say.SHORT(room), ROOM: say.ROOM(room) }),
    news: () => of({ NEAR: say.NEAR(String(newsMinutes)), FAR: say.FAR(String(newsMinutes)) }),
  }
  return own[dimension]() ?? key
}
