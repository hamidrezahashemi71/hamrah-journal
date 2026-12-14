import type { StatsReport } from '../../../shared/schemas/stats.ts'

/**
 * **The figures that answer what the page asks now** (SETUP-BULK-1, D-1190) — pure. After a write the same account and period are
 * read again, and the figures drawn stay until the new ones come: his place on the page stands, and so does the dialog that
 * wrote, opened from inside them. A report of another account or period is never drawn meanwhile: those would be wrong
 * figures under a right title.
 */
export function reportFor(report: StatsReport | null, asked: { readonly accountId: string; readonly from: string; readonly to: string }): StatsReport | null {
  return report !== null && report.account_id === asked.accountId && report.from === asked.from && report.to === asked.to ? report : null
}
