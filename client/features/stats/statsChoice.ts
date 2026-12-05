import { useState } from 'react'

import type { ReadableStorage, WritableStorage } from '../../app/language.ts'
import type { PageMoney } from '../day-rules/index.ts'

/**
 * **«آمار»'s own show / hide of its money** (STATS-EYE-1, D-1156; the owner's ruling 2026-12-05) — its eye's choice, a
 * preference of this browser as the header's is (D-576): shown unless this browser said otherwise; storage that throws — a
 * private window, blocked site data — reads as shown and writes as nothing, never as an error. One choice for the page,
 * whatever the account (scope-warden's cut: no key per account, no sync between tabs). "Shown" is never more than the rule
 * allows: the page's money is then the rule's (`by-rule`), and the rule fails closed (D-1142).
 */
export const STATS_MONEY_KEY = 'hamrah.statsMoney'

export function readStatsChoice(storage: () => ReadableStorage): PageMoney {
  try {
    return storage().getItem(STATS_MONEY_KEY) === 'hidden' ? 'hidden' : 'by-rule'
  } catch {
    return 'by-rule'
  }
}

/** False when the browser refused it — the page still changes, it just will not be remembered. */
export function writeStatsChoice(storage: () => WritableStorage, money: PageMoney): boolean {
  try {
    storage().setItem(STATS_MONEY_KEY, money === 'hidden' ? 'hidden' : 'shown')
    return true
  } catch {
    return false
  }
}

/** The page's choice, read once as it mounts and written on each press. */
export function useStatsChoice(): readonly [PageMoney, (money: PageMoney) => void] {
  const [money, setMoney] = useState(() => readStatsChoice(() => window.localStorage))
  const choose = (next: PageMoney): void => {
    setMoney(next)
    writeStatsChoice(() => window.localStorage, next)
  }
  return [money, choose]
}
