import type { BrokerClockOffset } from './broker-clock-offset.ts'

/**
 * **What `journal.json`'s clock measurements must satisfy before a restore touches anything** (0015, day 23B-3; D-351).
 * Moved out of `backup.ts` when it took that file past the ~250-line rule; `BackupSchema`'s refinement adds each issue.
 *
 * - **One key once** — `broker_clock_offsets`' primary key, for the duplicate-id loop's reason: refused here, as a
 *   sentence, rather than at step 4 as a constraint string after the image files are already copied.
 * - **Its account is in the file** — the foreign key, for the same reason.
 */
export interface MeasurementIssue {
  readonly path: (string | number)[]
  readonly message: string
}

export function clockMeasurementIssues(rows: readonly BrokerClockOffset[], accountIds: ReadonlySet<string>): MeasurementIssue[] {
  const seen = new Set<string>()
  return rows.flatMap((row, index): MeasurementIssue[] => {
    const key = `${row.account_id}/${row.broker_day}/${String(row.offset_minutes)}`
    const twice = seen.has(key)
    seen.add(key)
    return [
      ...(twice ? [{ path: ['broker_clock_offsets', index], message: `the clock measurement ${key} is in this backup twice — this backup is damaged` }] : []),
      ...(accountIds.has(row.account_id) ? [] : [{
        path: ['broker_clock_offsets', index, 'account_id'],
        message: `a clock measurement belongs to account ${row.account_id}, which is not in this backup`,
      }]),
    ]
  })
}
