import { formatScaled } from '../../../shared/price.ts'
import type { BreakoutSnapshot } from '../../../shared/schemas/breakout.ts'
import { floorDiv } from '../../../shared/sp2l/params.ts'
import type { Words } from '../../app/locale/words.ts'
import type en from './locale/en.ts'

/**
 * **A breakout snapshot as one line** (BRK-1, D-873) — the brief's «بریک‌اوت: فشردگی 0.62 · 3 تاچ · کانال · جا 2.40R ·
 * لندن · خبر …». Pure. Null while it is pending: there is nothing to say yet, and it is not "unknown". A part whose
 * figure the journal could not derive is left out, never shown as zero; a snapshot with none is «نامعلوم».
 *
 * The ratio to hundredths, truncated as stored (`6299` bp is 0.62); R to hundredths; minutes whole.
 */
export function breakoutLine(snapshot: BreakoutSnapshot | null, words: Words<typeof en>): string | null {
  if (snapshot === null || snapshot.brk_computed_at === null) return null
  const parts = [
    snapshot.brk_compression_bp === null ? null : words.compression(formatScaled(floorDiv(snapshot.brk_compression_bp, 100), 100)),
    snapshot.brk_touch_count === null ? null : words.touches(snapshot.brk_touch_count),
    snapshot.brk_approach === null ? null : words.approach[snapshot.brk_approach],
    snapshot.brk_room_r_hundredths === null ? null : words.room(formatScaled(snapshot.brk_room_r_hundredths, 100)),
    snapshot.brk_session === null ? null : words.session[snapshot.brk_session],
    snapshot.brk_news_minutes === null ? null : newsPart(snapshot.brk_news_minutes, words),
  ].filter((part): part is string => part !== null)
  return parts.length === 0 ? words.unknown : `${words.lead} ${parts.join(' · ')}`
}

function newsPart(minutes: number, words: Words<typeof en>): string {
  if (minutes === 0) return words.news.now
  return minutes < 0 ? words.news.ahead(-minutes) : words.news.since(minutes)
}
