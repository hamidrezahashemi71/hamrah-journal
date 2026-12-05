import type { ReactNode } from 'react'

import { PageMoneyContext, type PageMoney } from './dayRules.ts'

/**
 * **A page's own hide, lent to what it draws** (STATS-EYE-1, D-1156): `hidden` veils every figure under it whatever the
 * rule says; `by-rule` leaves the rule alone — never shows more than it. Held by the page (its eye, `PageEye`).
 */
export function PageMoneyScope({ money, children }: { money: PageMoney; children: ReactNode }) {
  return <PageMoneyContext value={money}>{children}</PageMoneyContext>
}
