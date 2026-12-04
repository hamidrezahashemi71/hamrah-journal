import { useContext, type ReactNode } from 'react'

import { DayRulesContext } from './dayRules.ts'
import { DayRulesProvider } from './DayRulesProvider.tsx'

/**
 * **A page that draws one account's money reads THAT account's day rules** (the owner, 2026-12-04, decision 1 of BATCH 5's
 * report; D-1144). The app reads the rules of one account — the day page's, else the last one he was on (D-666) — and
 * the veil fails closed for any other (D-1142), so «آمار» of another account and the accounts page's reconcile dialog drew
 * their money hidden with nothing to lift it. Around such a page's figures this reads the account's own rules, with the
 * same provider and the same refreshes, and still fails closed while that read is on its way or has failed.
 *
 * The rules account itself is passed through — its one read already held. A look he takes inside is the same look as
 * anywhere else (`DayRulesProvider` shares them), so the eye here and the header's agree.
 */
export function AccountRules({ accountId, children }: { accountId: string; children: ReactNode }) {
  const outer = useContext(DayRulesContext)
  if (outer.accountId === accountId) return <>{children}</>
  return <DayRulesProvider accountId={accountId}>{children}</DayRulesProvider>
}
