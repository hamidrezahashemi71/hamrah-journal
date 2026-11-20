import type { ArtifactId } from '../../../shared/modules/manifest.ts'
import type { AreaId, ExternalArtifact, ModuleManifest } from '../../../shared/modules/registry.ts'

/**
 * **«افزونه‌ها» as rows** (MOD-1, D-1058) — pure: the manifests and the one read the page makes in, one row per area out.
 * The component only says it (UI_DESIGN_SYSTEM.md §4, «Status checklist»'s rule: `rows.ts` decides).
 *
 * **The version seen** is only what the journal already reads (scope-warden's cut — no new route): the executor EA's
 * heartbeat, for the page's account's login, through `GET /api/executor/accounts/:id`. The recorder's heartbeat and
 * HamrahPrep's files carry no version; the connector says its version on `/health`, which the journal does not read.
 */
export type ExecutorRead =
  | { readonly state: 'no-account' }
  | { readonly state: 'reading' }
  | { readonly state: 'failed' }
  | { readonly state: 'read'; readonly login: number | null; readonly version: string | null }

export type Seen =
  | { readonly state: 'version'; readonly version: string; readonly login: number }
  | { readonly state: 'not-running'; readonly login: number }
  | { readonly state: 'no-login' | 'no-account' | 'reading' | 'failed' | 'reports-none' | 'not-read' }

export interface Need {
  readonly artifact: ArtifactId
  readonly name: string
  readonly minimum: string | null
  readonly seen: Seen
}

export interface AreaRow {
  readonly id: AreaId
  /** Off this computer; empty for "nothing outside this computer". */
  readonly hosts: readonly string[]
  readonly needs: readonly Need[]
}

function executorSeen(read: ExecutorRead): Seen {
  if (read.state !== 'read') return { state: read.state }
  if (read.login === null) return { state: 'no-login' }
  return read.version === null ? { state: 'not-running', login: read.login } : { state: 'version', version: read.version, login: read.login }
}

export function seenOf(artifact: ExternalArtifact, executor: ExecutorRead): Seen {
  if (artifact.heartbeat === 'executor-heartbeat') return executorSeen(executor)
  if (artifact.heartbeat === 'connector-health') return { state: 'not-read' }
  return { state: 'reports-none' }
}

export function rowsOf(manifests: readonly ModuleManifest[], executor: ExecutorRead): AreaRow[] {
  return manifests.map((manifest) => ({
    id: manifest.id,
    hosts: manifest.egress,
    needs: manifest.external.map((artifact) => ({ artifact: artifact.id, name: artifact.name, minimum: artifact.minimum, seen: seenOf(artifact, executor) })),
  }))
}
