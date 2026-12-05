import { createContext, useContext } from 'react'

import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import { localDay } from '../../../shared/time.ts'

/**
 * **Today's day rules, for every view** (GREEN-2, D-666, D-667): what `DayRulesProvider` read for the account on
 * screen, and the looks he took at the hidden balance this session.
 *
 * - **Q1's gate** — the banner on every view and the sizing panel's ✖ row read the same answer.
 * - **G8's veil** — with the balance off for the day, the balance and today's money are «••••». A look (the eye) is
 *   for this session only: it is held in memory under the account and the day, so a reload or the rollover veils
 *   again, and each look is counted for the day review (`reveals.ts`).
 *
 * **The switch fails CLOSED** (the owner, 2026-12-04; D-1142, replacing "a read that failed veils nothing"): the figures
 * are veiled until a read of this account's rules has said the balance shows — while it is on its way, after it failed,
 * and for an account the read is not of. Each figure then wears the hidden form it already has (`Veiled`, R, % of the
 * day's start); never a wrong number.
 */
export interface DayRulesState {
  readonly accountId: string | null
  readonly status: 'loading' | 'ready' | 'failed'
  readonly today: DayRulesToday | null
  /** The test harness's pin is set in this browser (`veil.ts`): nothing is veiled. */
  readonly unveiled: boolean
  /** The account-and-day keys he looked at in this session. */
  readonly revealed: ReadonlySet<string>
  readonly reveal: () => void
  readonly hide: () => void
}

const NONE: DayRulesState = { accountId: null, status: 'failed', today: null, unveiled: false, revealed: new Set(), reveal: () => undefined, hide: () => undefined }

export const DayRulesContext = createContext<DayRulesState>(NONE)

/**
 * **A page's own hide** (STATS-EYE-1, D-1156): a page with its own eye — «آمار» — may veil every figure under it, whatever
 * the rule says and whatever look he holds (`hidden`). It never shows more than the rule: `by-rule` leaves the rule alone.
 * Outside such a page — the day page, the cards, the guard — `by-rule`, and nothing changes.
 */
export type PageMoney = 'by-rule' | 'hidden'
export const PageMoneyContext = createContext<PageMoney>('by-rule')

/** The day the rules are of: the account's broker day, or his own when the server could name none (no clock). */
export const rulesDay = (today: DayRulesToday | null): string => today?.day ?? localDay()
export const revealKey = (accountId: string, day: string): string => `${accountId}:${day}`

/** Today's rules of this account, once read — null while loading, after a failure, or for another account. */
export function useDayRules(accountId: string | null): DayRulesToday | null {
  const state = useContext(DayRulesContext)
  return state.accountId === accountId && state.status === 'ready' ? state.today : null
}

export interface BalanceVeil {
  /**
   * The balance is off for today — by his switch, by the account's type, or because no read has yet said it shows (fails
   * closed, D-1142) — whether or not he is looking now.
   */
  readonly off: boolean
  /** He pressed the eye to look, this session, today. */
  readonly revealed: boolean
  /** This account's rules, read or failed — not on their way, not another account's: a look here lifts its own (D-1144). */
  readonly canLook: boolean
  readonly reveal: () => void
  readonly hide: () => void
  /**
   * Whether a figure of `day` is veiled now. Without a day: the balance itself, which is always today's. Always while a
   * page's own hide is on (`PageMoneyContext`, D-1156); `off` and `revealed` stay the rule's.
   */
  readonly veiled: (day?: string) => boolean
}

export function useBalanceVeil(accountId: string | null): BalanceVeil {
  const state = useContext(DayRulesContext)
  const page = useContext(PageMoneyContext)
  const mine = accountId !== null && state.accountId === accountId
  const day = rulesDay(state.today)
  const revealed = mine && state.revealed.has(revealKey(accountId, day))
  // Shown only once a read of THIS account's rules said so (D-1142): loading, failed, another account's read — or no
  // account yet (the header while its account loads) — hides it.
  const answered = mine && state.status === 'ready'
  const off = !state.unveiled && !(answered && state.today?.balance_shown === true)
  // Unread, the broker's day may still be the day before his tab's: that one is hidden too, never an earlier one.
  const from = answered ? day : dayBefore(day)
  return {
    off,
    revealed,
    canLook: mine && state.status !== 'loading',
    reveal: state.reveal,
    hide: state.hide,
    // Today's and later: in the half hour his tab is a day ahead of the broker's, its cards are still the live day's.
    veiled: (of?: string) => page === 'hidden' || (off && !revealed && (of === undefined || of >= from)),
  }
}

/** The calendar day before `day` — UTC arithmetic on the date alone, as `journal/month.ts`' `shiftDay`. */
function dayBefore(day: string): string {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  const before = new Date(Date.UTC(year, month - 1, date - 1))
  const pad = (value: number, width = 2): string => String(value).padStart(width, '0')
  return `${pad(before.getUTCFullYear(), 4)}-${pad(before.getUTCMonth() + 1)}-${pad(before.getUTCDate())}`
}
