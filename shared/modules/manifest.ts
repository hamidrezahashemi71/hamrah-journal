/**
 * **What one area of the journal is, as data** (MOD-1, D-1057; `specs\HAMRAH_MODULES_SPEC_v0.1.md` §4). Every area of the
 * spec's §2 has one manifest in `areas/`, and the registry (`registry.ts`) is the one list of them. Every one is
 * `kind: 'core'` but `scan` (SCAN-1, D-1192), and nothing reads a manifest to decide anything: Settings → «افزونه‌ها» shows them, and the guard tests
 * hold their facts to the code. A later session converts an area by changing its one file.
 *
 * **Literals only.** A manifest never imports the constant it repeats (`'executor.json'`, not `EXECUTOR_TOKEN_FILE`):
 * this folder is core, and an import from a module's folder would be a core → module edge the ratchet refuses (C13,
 * D-1054). The tests import the real constants and compare.
 */

/** The 7 core areas of §2, its 9 modules, SCAN-1's market snapshot, and Farsi (ruled a module, O4) — in the order Settings lists them. */
export const AREA_IDS = [
  'journal', 'stats', 'risk', 'metatrader', 'backup', 'settings', 'reminders',
  'executor', 'chart-lines', 'prep', 'signals', 'ai', 'telegram', 'mentor', 'sim', 'breakouts', 'scan', 'lang-fa',
] as const

export type AreaId = (typeof AREA_IDS)[number]

/** The programs that run outside the journal (§1 "external artifact"). */
export const ARTIFACT_IDS = ['connector', 'recorder', 'executor-ea', 'prep-indicator'] as const

export type ArtifactId = (typeof ARTIFACT_IDS)[number]

/**
 * How the journal knows the artifact is there — and whether that says its version:
 * - `connector-health`: its `GET /health` answers with its version; the journal does not read that route today;
 * - `recorder-reader`: the recorder EA's reader file per login, `v1,<gmt_unix>` — alive, never a version;
 * - `executor-heartbeat`: `HamrahExecutor`'s heartbeat file per login, which carries `version=`;
 * - `prep-status`: `HamrahPrep`'s status file per chart (1.03, CHART-1, D-1131), which carries its version, each display
 *   switch and what it last drew — «اندیکاتور» reads it; 1.02 writes none;
 * - `none`: nothing to read — it only writes files the journal reads, or reads files the journal writes.
 */
export type HeartbeatKind = 'connector-health' | 'recorder-reader' | 'executor-heartbeat' | 'prep-status' | 'none'

export interface ExternalArtifact {
  readonly id: ArtifactId
  /** Its own name, as MetaTrader or Python lists it. */
  readonly name: string
  /** The least version the journal works with in full; null when the journal checks none. */
  readonly minimum: string | null
  readonly heartbeat: HeartbeatKind
}

export interface ModuleManifest {
  readonly id: AreaId
  /** `'core'` for every area (MOD-1) but `scan`, the first `'module'`: off by default, on per account (SCAN-1, D-1192). */
  readonly kind: 'core' | 'module'
  /** The areas it needs in order to do anything — the MetaTrader read path, mostly. */
  readonly requires: readonly AreaId[]
  /** A licence feature key; null = every plan. */
  readonly entitlement: string | null
  /** The terms a user accepts before it is on; null = none asked. */
  readonly consent: { readonly id: string; readonly version: number } | null
  /** The hosts off this computer it sends to (C15). Loopback — the connector, the simulator's replay — is not egress. */
  readonly egress: readonly string[]
  /** File names under `<data root>/secrets/` it reads. */
  readonly secrets: readonly string[]
  /**
   * **The tables whose rows are this area's** — each table of the schema in exactly one manifest. Not "the tables it
   * writes": a restore and an account's delete write every table, so that reading would give `backup` all of them.
   * The schema itself stays core (§3 rule 4).
   */
  readonly tables: readonly string[]
  readonly external: readonly ExternalArtifact[]
}
