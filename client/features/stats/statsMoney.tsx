import { createContext, useContext, type ReactNode } from 'react'

import { useBalanceVeil } from '../day-rules/index.ts'

/**
 * **Whether «آمار» may draw money** (STATS-HIDE-1, D-1150): `shown`, or `veiled` — each figure in its hidden form, R where
 * it has one, «••••» where not. One answer for the whole page — the balance itself, `veiled()` of the page's own account
 * (D-1142 fails closed, D-1144 its own account's rules) — so a tile, an axis, a legend and a table never disagree. The
 * trade table alone is veiled row by row, by each row's own day (D-1018).
 */
export type StatsMoney = 'shown' | 'veiled'

/** Outside a scope nothing says whose money it is: veiled (fails closed, as D-1142). */
export const StatsMoneyContext = createContext<StatsMoney>('veiled')

export const useStatsMoney = (): StatsMoney => useContext(StatsMoneyContext)

/** The page's answer, from the veil of the account the report is of — read once, lent to every block. */
export function StatsMoneyScope({ accountId, children }: { accountId: string; children: ReactNode }) {
  const veil = useBalanceVeil(accountId)
  return <StatsMoneyContext value={veil.veiled() ? 'veiled' : 'shown'}>{children}</StatsMoneyContext>
}
