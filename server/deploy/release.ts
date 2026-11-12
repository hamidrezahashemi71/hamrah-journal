import fs from 'node:fs'
import path from 'node:path'

import { LIVE_CONFIG_FILE, liveConfigText } from '../db/live-config.ts'
import { gatherFacts, getJson, git, journalHealth, portHeld, RELEASED_FILE } from './facts.ts'
import { samePath, type ReleaseLayout } from './layout.ts'
import { decideRelease, type HealthAnswer, type ReleasePlan } from './release-plan.ts'
import { stoppedReport, type Stage } from './release-messages.ts'

/**
 * **`scripts\release.ps1 <commit>` — his one hand-over command** (DEPLOY-1, D-971).
 *
 * Every check first (`facts.ts`, `release-plan.ts`): a refusal stops nothing. Then, on a first release, the live checkout
 * is made — worktree, install, build, `live.json` last — while his journal still runs, so the cut-over's downtime is one
 * stop and one start. Then: stop both services → check out (install, build only if needed) → `db:migrate` in the live
 * checkout (the image first, as always; then the simulator's journal) → start → both health answers, compared.
 *
 * Anything that fails after the stop says so in capitals, with the state reached and the way back — rollback is a
 * documented step, never automatic (scripts\README.md, "Going back").
 */
export interface ReleaseEffects {
  /** `install-startup.ps1 -Stop` from the live checkout: both services, by port. */
  stop(liveRoot: string): Promise<void>
  install(liveRoot: string): Promise<void>
  build(liveRoot: string): Promise<void>
  /** `db:migrate` in the live checkout — his journal, or `--journal sim`. Its output; a failure throws with it. */
  migrate(liveRoot: string, journal: 'work' | 'sim'): Promise<string>
  /** `repoint`: the full `install-startup.ps1` (both shortcuts re-pointed, Python pinned, both started); else `-Start`. */
  start(liveRoot: string, repoint: boolean): Promise<void>
}

export interface ReleaseRequest {
  readonly commitish: string
  readonly allowOpen: boolean
  /** `-Check`: every check and the plan, and nothing else — the first step of "Going back" (data-integrity-reviewer M2). */
  readonly check?: boolean
}

/** How long each wait may take. His journal listens in ~0.5 s and loads in seconds; a cold start is slower. */
export interface ReleaseWaits {
  readonly portsFreeMs: number
  readonly journalMs: number
  readonly connectorMs: number
}
export const RELEASE_WAITS: ReleaseWaits = { portsFreeMs: 15_000, journalMs: 90_000, connectorMs: 30_000 }

/** The release's one timer, shared by `move-data.ts` (D-973) — the two hand-run tools wait the same way, in one file. */
export const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms) })

export async function until<T>(deadlineMs: number, read: () => Promise<T>, done: (value: T) => boolean): Promise<{ value: T; done: boolean }> {
  const end = Date.now() + deadlineMs
  let value = await read()
  while (!done(value) && Date.now() < end) {
    await sleep(300)
    value = await read()
  }
  return { value, done: done(value) }
}

function describePlan(plan: ReleasePlan, layout: ReleaseLayout, log: (line: string) => void): void {
  log(`  commit     ${plan.sha} — gate green ${plan.gatedAt}`)
  log(`  live       ${layout.liveRoot}${plan.create ? '   (created now: the first release)' : plan.first ? '   (its setup is finished now)' : `   from ${plan.from ?? 'unknown'}`}`)
  log(`  journal    ${layout.dataRoot}   ${plan.pending.length === 0 ? 'nothing to migrate' : `migrates ${plan.pending.join(', ')}`}`)
  if (plan.simPending !== null) log(`  simulator  ${plan.simPending.length === 0 ? 'nothing to migrate' : `migrates ${plan.simPending.join(', ')}`}`)
  log(`  install    ${plan.install ? 'yes' : 'no — package.json and the lockfile are unchanged'}`)
  log(`  build      ${plan.build ? 'yes' : 'no — no change reaches the client'}`)
  for (const note of plan.notes) log(`  note       ${note}`)
}

async function setUp(plan: ReleasePlan, layout: ReleaseLayout, effects: ReleaseEffects, log: (line: string) => void): Promise<void> {
  const live = layout.liveRoot
  if (plan.create) git(layout.devRoot, ['worktree', 'add', '--detach', live, plan.sha])
  else git(live, ['checkout', '--detach', plan.sha])
  log(`release — ${live} is at ${plan.sha} (his journal still runs from where it runs)`)
  if (plan.install) await effects.install(live)
  if (plan.build) await effects.build(live)
  // Last: until this file exists the folder is not the live checkout, and install-startup.ps1 does not start from it.
  fs.writeFileSync(path.join(live, LIVE_CONFIG_FILE), liveConfigText(layout.dataRoot))
  log(`release — ${LIVE_CONFIG_FILE} written: this checkout serves ${layout.dataRoot}`)
}

const imageOf = (output: string): string | null => /image before anything was applied: (.+)$/m.exec(output)?.[1]?.trim() ?? null

/** The journal answers from the live checkout, at the commit, on his data root. */
const isReleased = (plan: ReleasePlan, layout: ReleaseLayout) => (health: HealthAnswer | null): boolean =>
  health !== null && health.commit === plan.sha && typeof health.code_root === 'string' && samePath(health.code_root, layout.liveRoot) &&
  typeof health.data_root === 'string' && samePath(health.data_root, layout.dataRoot)

async function afterStop(plan: ReleasePlan, layout: ReleaseLayout, effects: ReleaseEffects, waits: ReleaseWaits, log: (line: string) => void): Promise<number> {
  const live = layout.liveRoot
  let stage: Stage = 'stop'
  let image: string | null = null
  try {
    log('release — stopping his journal and the connector')
    await effects.stop(live)
    const freed = await until(waits.portsFreeMs, () => Promise.all(layout.stopPorts.map(portHeld)), (held) => held.every((one) => !one))
    if (!freed.done) throw new Error(`still held after the stop: ${layout.stopPorts.filter((_port, at) => freed.value[at]).join(', ')}`)
    if (!plan.first) {
      stage = 'checkout'
      git(live, ['checkout', '--detach', plan.sha])
      log(`release — ${live} is at ${plan.sha}`)
      if (plan.install) { stage = 'install'; await effects.install(live) }
      if (plan.build) { stage = 'build'; await effects.build(live) }
    }
    if (plan.pending.length > 0) {
      stage = 'migrate'
      const output = await effects.migrate(live, 'work')
      image = imageOf(output)
      log(output.trimEnd())
    }
    if (plan.simPending !== null && plan.simPending.length > 0) {
      // His journal does not wait on the practice one: a refusal is said, and the simulator refuses to start until it is done.
      try {
        log((await effects.migrate(live, 'sim')).trimEnd())
      } catch (cause: unknown) {
        log(`release — the simulator journal was NOT migrated (${cause instanceof Error ? cause.message : String(cause)}).`)
        log(`  It refuses to start until it is: end the simulator, then in ${live}: pnpm db:migrate --journal sim`)
      }
    }
    stage = 'start'
    log(`release — starting both from ${live}`)
    await effects.start(live, plan.repoint)
    stage = 'health'
    const journal = await until(waits.journalMs, () => journalHealth(layout.journalPort), isReleased(plan, layout))
    log(`  his journal  ${JSON.stringify(journal.value)}`)
    if (!journal.done) throw new Error(`/api/health on ${String(layout.journalPort)} does not answer ${plan.sha} from ${live}`)
    // Only now: the shortcuts point here, so later releases may only -Start (N2).
    fs.writeFileSync(path.join(live, RELEASED_FILE), `${JSON.stringify({ v: 1, commit: plan.sha, at: new Date().toISOString() }, null, 2)}\n`)
  } catch (cause: unknown) {
    // A failed db:migrate carries its output, and in it the image it took (data-integrity-reviewer m1).
    if (image === null && stage === 'migrate' && cause instanceof Error) image = imageOf(cause.message)
    for (const line of stoppedReport({ stage, plan, layout, image, cause })) log(line)
    return 1
  }
  const connector = await until(waits.connectorMs, () => getJson(`${layout.connectorUrl}/health`), (body) => (body as { commit?: unknown } | null)?.commit === plan.sha)
  log(`  connector    ${JSON.stringify(connector.value)}`)
  if (!connector.done) {
    log(`release — his journal runs ${plan.sha} from ${live}, but the connector does not answer that commit. Start it:`)
    log('    powershell -ExecutionPolicy Bypass -File scripts\\install-startup.ps1 -Connector -Start')
    return 1
  }
  log(`release — done: ${plan.sha} runs from ${live}${image === null ? '' : `; the image before its migrations: ${image}`}`)
  return 0
}

export async function release(request: ReleaseRequest, layout: ReleaseLayout, effects: ReleaseEffects, log: (line: string) => void, waits: ReleaseWaits = RELEASE_WAITS): Promise<number> {
  log(`release — ${request.commitish} into ${layout.liveRoot}`)
  let decision
  try {
    decision = decideRelease(await gatherFacts(request.commitish, request.allowOpen, layout), layout)
  } catch (cause: unknown) {
    log(`release — REFUSED: ${cause instanceof Error ? cause.message : String(cause)}`)
    log('  Nothing was stopped or changed.')
    return 1
  }
  if (!decision.ok) {
    log('release — REFUSED:')
    for (const refusal of decision.refusals) log(`  - ${refusal}`)
    log('  Nothing was stopped or changed.')
    return 1
  }
  describePlan(decision.plan, layout, log)
  if (request.check === true) {
    log('release — checked only (-Check): nothing was stopped or changed.')
    return 0
  }
  if (decision.plan.first) {
    try {
      await setUp(decision.plan, layout, effects, log)
    } catch (cause: unknown) {
      log(`release — the setup of ${layout.liveRoot} failed: ${cause instanceof Error ? cause.message : String(cause)}`)
      log('  His journal was never stopped: it runs as it did. Run the release again once this is fixed.')
      return 1
    }
  }
  return afterStop(decision.plan, layout, effects, waits, log)
}
