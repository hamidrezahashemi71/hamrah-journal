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
 * **While the rules are still loading, the figures are veiled** — a prop account's balance must not flash on screen
 * before the answer arrives. A read that failed veils nothing: the screen is then as it was before GREEN-2.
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

/** The day the rules are of: the account's broker day, or his own when the server could name none (no clock). */
export const rulesDay = (today: DayRulesToday | null): string => today?.day ?? localDay()
export const revealKey = (accountId: string, day: string): string => `${accountId}:${day}`

/** Today's rules of this account, once read — null while loading, after a failure, or for another account. */
export function useDayRules(accountId: string | null): DayRulesToday | null {
  const state = useContext(DayRulesContext)
  return state.accountId === accountId && state.status === 'ready' ? state.today : null
}

export interface BalanceVeil {
  /** The balance is off for today — by his switch or by the account's type — whether or not he is looking now. */
  readonly off: boolean
  /** He pressed the eye to look, this session, today. */
  readonly revealed: boolean
  readonly reveal: () => void
  readonly hide: () => void
  /** Whether a figure of `day` is veiled now. Without a day: the balance itself, which is always today's. */
  readonly veiled: (day?: string) => boolean
}

export function useBalanceVeil(accountId: string | null): BalanceVeil {
  const state = useContext(DayRulesContext)
  const mine = accountId !== null && state.accountId === accountId
  const day = rulesDay(state.today)
  const revealed = mine && state.revealed.has(revealKey(accountId, day))
  const off = mine && !state.unveiled && (state.status === 'loading' || (state.status === 'ready' && state.today?.balance_shown === false))
  return {
    off,
    revealed,
    reveal: state.reveal,
    hide: state.hide,
    // Today's and later: in the half hour his tab is a day ahead of the broker's, its cards are still the live day's.
    veiled: (of?: string) => off && !revealed && (of === undefined || of >= day),
  }
}
