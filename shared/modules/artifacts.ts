import type { ExternalArtifact } from './manifest.ts'

/**
 * **The four programs that run outside the journal** (MOD-1, D-1057), each named once and listed by the manifests that
 * need it. Read from the code on 2026-11-21: the journal compares a version only for `HamrahExecutor` — a price
 * condition is refused below 1.02 (`PRICE_EA_VERSION`, `registry.test.ts` holds the two equal). Since CHART-1 (D-1131)
 * `HamrahPrep` 1.03 says its version in its status file: «اندیکاتور» shows it, and below 1.03 the tab says it has not
 * seen the indicator (`registry.test.ts` holds the minimum to the source's own version).
 */
export const CONNECTOR: ExternalArtifact = { id: 'connector', name: 'hamrah-journal-connector', minimum: null, heartbeat: 'connector-health' }

export const RECORDER: ExternalArtifact = { id: 'recorder', name: 'HamrahRecorder', minimum: null, heartbeat: 'recorder-reader' }

export const EXECUTOR_EA: ExternalArtifact = { id: 'executor-ea', name: 'HamrahExecutor', minimum: '1.02', heartbeat: 'executor-heartbeat' }

export const PREP_INDICATOR: ExternalArtifact = { id: 'prep-indicator', name: 'HamrahPrep', minimum: '1.03', heartbeat: 'prep-status' }
