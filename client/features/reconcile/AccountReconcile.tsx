import type { Account } from '../../../shared/schemas/account.ts'
import { useResource } from '../../app/useResource.ts'
import { readReconciliation } from './api.ts'
import { ReconcileBadge } from './ReconcileBadge.tsx'

/**
 * **The badge on `#/accounts`** (day 23B-2) — one account's row, read when the page loads. Nothing on that page writes
 * a card except "sync what's missing" itself, which re-reads this badge and the page's balances (`onSynced`). An account
 * bound to no MetaTrader login is never asked: there is nothing to compare it with.
 */
export function AccountReconcile({ account, onSynced }: { account: Account; onSynced: () => void }) {
  const reconciliation = useResource((signal) => readReconciliation(account.id, signal), [account.id])
  return (
    <ReconcileBadge
      reconciliation={reconciliation}
      account={account}
      onSynced={() => { reconciliation.reload(); onSynced() }}
    />
  )
}
