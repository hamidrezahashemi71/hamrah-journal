import { brokerDayOfUnix, brokerMidnight, DAY_SECONDS } from '../broker-day.ts'
import { MAIN_PLAY_NAME } from '../schemas/setup.ts'

/**
 * **The 30-day one-setup challenge, counted** (SMB7-C, the owner's SMB7 item 8b and his plan-mode ruling R2, 2026-11-10)
 * — the measurable form of committing to an identity. Pure: every trade, routine day and the day "today" are arguments.
 *
 * It runs **30 calendar days from the day he switched it on**, and never resets: a broken day is said plainly, by its
 * date, and the count goes on. Each day of the window up to today is one of three:
 *
 *   ADHERENT   at least one trade, and every one has a setup and is on the account's list (`setup_outside = false`,
 *              SURVIVE-1's TradeStamps fact as the analytics read it), named before the trade closed (D-1188: a play put on
 *              afterwards never mends a day) — or no trade at all **and** the routine finished
 *              (S7: a day he prepared and kept out is the challenge kept)
 *   BROKEN     any trade with no setup, «Main» (the built-in play — a day on it is no book play; HOUG-1 kept the
 *              rule, the owner's to change), a setup off the list, or one named after the close
 *   EMPTY      no trade and no finished routine — a weekend, a day away: neither kept nor broken
 *
 * The list is the account's setup lock (SURVIVE-1 §3). With it off there is nothing to be on: `NO_LIST`, nothing
 * counted — the line says so, never a guess. A trade the analytics could not stamp (`setup_outside` null) cannot be
 * shown on the list, so it is not adherent.
 */
export const CHALLENGE_DAYS = 30

export type ChallengeDayState = 'ADHERENT' | 'BROKEN' | 'EMPTY'

/** A trade as the stats readers give it (`server/domain/stats/rows.ts`'s `TradeRow`). */
export interface ChallengeTrade {
  readonly journal_day: string
  /** The setup's name and version; null untagged; `Main` the built-in play (HOUG-1). */
  readonly setup: string | null
  readonly setup_outside: boolean | null
  /** Its setup was put on it after it had closed (D-1187); null when it has none. */
  readonly setup_named_after_close: boolean | null
}

export interface ChallengeDay {
  readonly day: string
  readonly state: ChallengeDayState
}

export type Challenge =
  | { readonly state: 'OFF' }
  | { readonly state: 'NO_LIST'; readonly from: string }
  | {
    readonly state: 'ON'
    readonly from: string
    /** The window's last day, `from` + 29. */
    readonly to: string
    /** Which day of the 30 today is — 30 once the window is behind him. */
    readonly day_n: number
    readonly over: boolean
    readonly adherent: number
    /** The broken days, in order — each said by its date. */
    readonly broken: readonly string[]
    readonly days: readonly ChallengeDay[]
  }

export interface ChallengeInput {
  /** The day he switched it on; null while it is off. */
  readonly from: string | null
  /** The account's setup list is on (SURVIVE-1). */
  readonly listOn: boolean
  /** His day now. */
  readonly today: string
  readonly trades: readonly ChallengeTrade[]
  /** The days whose routine finished (`day_routines.finished_at`). */
  readonly routineDays: ReadonlySet<string>
}

const shift = (day: string, by: number): string => brokerDayOfUnix(brokerMidnight(day) + by * DAY_SECONDS)

/** A setup of his book — not never tagged, not the built-in «Main» (the dataset's `setup`, which spells it `Main`). */
const isNamed = (setup: string | null): boolean => setup !== null && setup !== MAIN_PLAY_NAME

export function challengeDayState(trades: readonly ChallengeTrade[], routineDone: boolean): ChallengeDayState {
  if (trades.length === 0) return routineDone ? 'ADHERENT' : 'EMPTY'
  return trades.every((trade) => isNamed(trade.setup) && trade.setup_outside === false && trade.setup_named_after_close === false) ? 'ADHERENT' : 'BROKEN'
}

export function challengeOf(input: ChallengeInput): Challenge {
  const { from } = input
  if (from === null) return { state: 'OFF' }
  if (!input.listOn) return { state: 'NO_LIST', from }
  const to = shift(from, CHALLENGE_DAYS - 1)
  const last = input.today < to ? input.today : to
  const days: ChallengeDay[] = []
  for (let index = 0; index < CHALLENGE_DAYS; index += 1) {
    const day = shift(from, index)
    if (day > last) break
    days.push({ day, state: challengeDayState(input.trades.filter((trade) => trade.journal_day === day), input.routineDays.has(day)) })
  }
  return {
    state: 'ON', from, to, day_n: days.length, over: input.today > to,
    adherent: days.filter((one) => one.state === 'ADHERENT').length,
    broken: days.filter((one) => one.state === 'BROKEN').map((one) => one.day),
    days,
  }
}
