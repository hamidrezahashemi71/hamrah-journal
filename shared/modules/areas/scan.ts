import type { ModuleManifest } from '../manifest.ts'

/**
 * **«تصویر بازار» — the market snapshot** (SCAN-1, Amendment A; D-1192): once a minute, for an account he turned it on for,
 * a file of the market and the account's day in the export folder, in an open format for any program he chooses to read.
 * **The first `kind: 'module'`**: off by default, on per account, with his consent to the switch's line recorded — its
 * version, its moment and the folder it named — in the area's one table (0093). Its own folders are `shared/scan/`,
 * `server/scan/` and `client/features/scan/`; core reaches it only through the guard's listeners and the composition.
 * Nothing leaves the computer, and it reads no secret: the file stays on this machine.
 */
export const manifest: ModuleManifest = {
  id: 'scan', kind: 'module', requires: ['metatrader'], entitlement: null, consent: { id: 'scan', version: 1 },
  egress: [], secrets: [], tables: ['scan_accounts'],
  external: [],
}
