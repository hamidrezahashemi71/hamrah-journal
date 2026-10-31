import { z } from 'zod'

import { ContextProposalRowSchema, SignalSchema, type ContextProposalRow, type Signal } from './signal.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **SIG-A's shadow signals and 09:30 proposals, in a backup** (0052, D-856) — spread into `BackupShapeSchema`. Optional,
 * as every list since 0015: a file from before 0052 holds none, and the journal is replaced as that file was. Both are
 * readings of a moment — the context in force when a signal completed, the morning's bars at 09:30 — that cannot be
 * read again, so a restore must not lose them.
 */
export const SIGNALS_BACKUP_SHAPE = {
  signals: z.array(SignalSchema).optional(),
  context_proposals: z.array(ContextProposalRowSchema).optional(),
}

/**
 * **0052's two lists, judged before a restore touches anything**: each id once; one signal per (account, symbol, minute)
 * and one proposal per (account, broker day) — the tables' UNIQUEs; each of an account the file holds.
 */
export function signalIssues(
  backup: { readonly signals?: readonly Signal[] | undefined; readonly context_proposals?: readonly ContextProposalRow[] | undefined },
  accountIds: ReadonlySet<string>,
): Issue[] {
  const issues: Issue[] = []
  const ids = new Set<string>()
  const minutes = new Set<string>()
  ;(backup.signals ?? []).forEach((signal, index) => {
    if (ids.has(signal.id)) issues.push({ path: ['signals', index, 'id'], message: `signal ${signal.id} is in this backup twice — this backup is damaged` })
    ids.add(signal.id)
    const minute = `${signal.account_id}/${signal.symbol}/${String(signal.signal_time)}`
    if (minutes.has(minute)) issues.push({ path: ['signals', index, 'signal_time'], message: `one account holds two ${signal.symbol} signals on one minute — this backup is damaged` })
    minutes.add(minute)
    if (!accountIds.has(signal.account_id)) {
      issues.push({ path: ['signals', index, 'account_id'], message: `a signal of ${signal.broker_day} belongs to account ${signal.account_id}, which is not in this backup` })
    }
  })
  const proposalIds = new Set<string>()
  const days = new Set<string>()
  ;(backup.context_proposals ?? []).forEach((proposal, index) => {
    if (proposalIds.has(proposal.id)) issues.push({ path: ['context_proposals', index, 'id'], message: `proposal ${proposal.id} is in this backup twice — this backup is damaged` })
    proposalIds.add(proposal.id)
    const day = `${proposal.account_id}/${proposal.broker_day}`
    if (days.has(day)) issues.push({ path: ['context_proposals', index, 'broker_day'], message: `${proposal.broker_day} has two proposals for one account — this backup is damaged` })
    days.add(day)
    if (!accountIds.has(proposal.account_id)) {
      issues.push({ path: ['context_proposals', index, 'account_id'], message: `the proposal of ${proposal.broker_day} belongs to account ${proposal.account_id}, which is not in this backup` })
    }
  })
  return issues
}
