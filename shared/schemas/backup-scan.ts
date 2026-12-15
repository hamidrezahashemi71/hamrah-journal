import { z } from 'zod'

import { ScanAccountSchema, type ScanAccount } from './scan-account.ts'

interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **Each account's switch of «تصویر بازار», in a backup** (0093, SCAN-1, D-1192) — the `scan` module's one table; a module's
 * rows go in every backup as core's do (the modules spec §3 rule 4). Optional, as every list since 0018: a file from before
 * 0093 holds none and restores with none — every account off, nothing back-filled. A file holding a row brings his consent
 * back as it stood; the writer writes again only to the folder that consent names.
 */
export const SCAN_BACKUP_SHAPE = {
  scan_accounts: z.array(ScanAccountSchema).optional(),
}

/**
 * Judged before a restore touches anything: one row per account (the key), and its account in the file (the foreign key).
 * Each row's own rules — the switch, the version, the instant, the folder — are its schema's.
 */
export function scanIssues(backup: { readonly scan_accounts?: readonly ScanAccount[] | undefined }, accountIds: ReadonlySet<string>): Issue[] {
  const issues: Issue[] = []
  const seen = new Set<string>()
  ;(backup.scan_accounts ?? []).forEach((row, index) => {
    if (seen.has(row.account_id)) issues.push({ path: ['scan_accounts', index, 'account_id'], message: `scan_accounts holds account ${row.account_id} twice — this backup is damaged` })
    seen.add(row.account_id)
    if (!accountIds.has(row.account_id)) {
      issues.push({ path: ['scan_accounts', index, 'account_id'], message: `a market-snapshot switch belongs to account ${row.account_id}, which is not in this backup` })
    }
  })
  return issues
}
