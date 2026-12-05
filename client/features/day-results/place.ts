import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'

/**
 * **Where «کارنامهٔ روز» stands — one pure decision for both of its hosts** (DAY-STATS-1 §2.1, D-1158): the side column
 * (the box, in the position feed's slot) and «وضعیت روز»'s reserved row (the narrow line, C3). The owner's point 5
 * (ruled 2026-11-25 17:30): a day still being traded shows the position feed, never a running tally beside an open trade.
 *
 * **A live day** is his local today OR the account's broker day (`rules.day`, D-541): for the hour and a half after his
 * midnight the broker's day is still trading on the tab he calls yesterday (D-683's day). **Today's box** only once that
 * day is ended by his stop (GREEN-3 D; final for the day — PAUSE-1 Q1 = B) AND MetaTrader holds no open position on the
 * account: «پایان روز» sweeps orders, never positions, so ended is not flat. "Cannot tell" (`openPositions` null — the
 * guard not watching this account, a status without the count, a read on its way) is never flat: the feed stays.
 * On the simulator's page (`playedClock`) a live day shows nothing of it, ended or not — its result is the simulator's own
 * reveal (law 1; D-759): the played day is the only one its veiled router reaches.
 */
export type DayResultsPlace =
  /** A day before both his day and the broker's: the box, and — where the column is not drawn — the narrow line. */
  | 'past'
  /** Today, ended and flat: the box in the feed's place (the narrow line is never drawn on a live day — scope-warden's cut). */
  | 'ended'
  /** His today, still live: the position feed. */
  | 'feed'
  /** Nothing of either: a day ahead of both, or the broker's live day on a tab that is not his today. */
  | 'none'

export interface PlaceInput {
  readonly day: string
  /** His local calendar day — the page's today (`localDay()`). */
  readonly localToday: string
  /** This account's rules for its broker day, once read — null while on their way, failed, or another account's. */
  readonly rules: Pick<DayRulesToday, 'day' | 'day_end'> | null
  /** Open positions on THIS account by the guard's live read; null when that cannot be told (never taken as 0). */
  readonly openPositions: number | null
  /** The page's clock is the simulator's played clock (`isPlayedClock()`, D-1143). */
  readonly playedClock: boolean
}

export function dayResultsPlace({ day, localToday, rules, openPositions, playedClock }: PlaceInput): DayResultsPlace {
  const brokerDay = rules?.day ?? null
  if (!isLiveDay(day, localToday, brokerDay)) return day > localToday && (brokerDay === null || day > brokerDay) ? 'none' : 'past'
  const feedOrNone: DayResultsPlace = day === localToday ? 'feed' : 'none'
  if (playedClock) return feedOrNone
  const endedAndFlat = rules !== null && brokerDay === day && rules.day_end !== null && openPositions === 0
  return endedAndFlat ? 'ended' : feedOrNone
}

/** His local today, or the broker's day as the account's rules name it. Unread rules: only his own day is known live. */
function isLiveDay(day: string, localToday: string, brokerDay: string | null): boolean {
  return day === localToday || (brokerDay !== null && day === brokerDay)
}

/**
 * Open positions on `accountId` by the guard's live read — the status watching THIS account and carrying the count;
 * otherwise null, "cannot tell" (not watching, another account, a status from before the field, no read yet), which
 * `dayResultsPlace` never takes for flat (§1.3). The host hands in today's live status only.
 */
export function openPositionsOf(status: GuardStatus | null, accountId: string): number | null {
  return status?.state === 'watching' && status.account_id === accountId ? (status.open_positions ?? null) : null
}
