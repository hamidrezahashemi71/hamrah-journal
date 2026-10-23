import type { Backup } from '../../shared/schemas/backup.ts'
import { accountTypesFor, type JournalInstance } from '../../shared/sim/instance.ts'
import { BackupRefused } from './refusal.ts'

/**
 * **A backup is restored only into the journal its accounts belong in** (SIM-D7, D-737) — before anything is touched.
 * His journal never takes a simulator's account (a simulated R would enter his real statistics), and the simulator
 * never takes his real accounts (his data copied into a practice journal). Both refused by name.
 */
export function refuseOtherInstance(journal: Backup, instance: JournalInstance): void {
  const allowed = accountTypesFor(instance)
  const foreign = journal.accounts.filter((account) => !allowed.includes(account.account_type))
  if (foreign.length === 0) return
  const names = foreign.map((account) => `${account.name} (${account.account_type})`).join(', ')
  throw new BackupRefused(instance === 'WORK'
    ? `this backup holds the simulator's account${foreign.length === 1 ? '' : 's'} ${names}, and his journal never does (SIM-D7). Nothing has been changed.`
    : `this backup holds his own account${foreign.length === 1 ? '' : 's'} ${names}; the simulator keeps only SIM accounts (SIM-D2). Nothing has been changed.`)
}
