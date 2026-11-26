import { EXECUTOR_EA } from '../artifacts.ts'
import type { ModuleManifest } from '../manifest.ts'

/**
 * **The plan executor** (§2 module; core until its dedicated session): request files into MetaTrader's Common folder on
 * his press, `HamrahExecutor` placing them; its token is the shared secret the EA is given.
 */
export const manifest: ModuleManifest = {
  id: 'executor', kind: 'core', requires: ['metatrader', 'risk'], entitlement: null, consent: null,
  egress: [], secrets: ['executor.json'],
  tables: ['executor_orders', 'executor_settlements'], // 0086 (EXEC-SENT-1): every decision about a doubt, with its order
  external: [EXECUTOR_EA],
}
