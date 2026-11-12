import fs from 'node:fs'
import path from 'node:path'

import { LIVE_CONFIG_FILE, liveConfigText, readLiveConfig } from '../db/live-config.ts'
import { journalHealth, portHeld } from './facts.ts'
import { samePath } from './layout.ts'
import { compareTrees, type MoveFiles } from './move-data-files.ts'
import { notAnsweredReport, putBackFailedReport, putBackNotAnswering, putBackSteps } from './move-data-messages.ts'
import { decideMove, type MoveFacts, type MoveLayout, type MovePlan } from './move-data-plan.ts'
import type { HealthAnswer } from './release-plan.ts'
import { until } from './release.ts'

/**
 * **`scripts\move-data.ps1` — his journal out of the development tree, into `hamrah-data`** (item 00, D-973).
 *
 * Every check first (`move-data-plan.ts`): a refusal stops nothing. Then: stop both → checkpoint and integrity_check on
 * the source → rename it `<name>.moved-<day>` → copy that into `hamrah-data.copying` → compare every file (count, size,
 * sha256) → rename the copy `hamrah-data` → `live.json` names it (the old text kept as `live.json.before-move`) → start
 * both → health must name `hamrah-data` from `hamrah-live`.
 *
 * **Up to the start, any failure puts everything back by itself** — the old folder its old name, `live.json` its old
 * text, the copy kept as `hamrah-data.failed-<stamp>` — and starts both on the old folder. **After the start, nothing is
 * put back**: a journal slower than the wait could still come up on `hamrah-data` after a put-back restored `live.json`,
 * and serve the copy while `live.json` names the old folder (design review, scenario A; `release.ts` never rolls back
 * after a stop for the same reason, D-971). It says what state it reached and the way back. Nothing is ever deleted.
 */
export interface MoveEffects {
  /** `install-startup.ps1 -Stop` from the live checkout: both services, by port. */
  stop(liveRoot: string): Promise<void>
  start(liveRoot: string): Promise<void>
  connectorOk(): Promise<boolean>
  /** Ctrl+C or the window closing since the move began: the put-back runs at the next step. */
  interrupted(): boolean
  now(): Date
}

export interface MoveWaits {
  readonly portsFreeMs: number
  readonly journalMs: number
  readonly connectorMs: number
}
export const MOVE_WAITS: MoveWaits = { portsFreeMs: 15_000, journalMs: 90_000, connectorMs: 30_000 }

/** What the steps had done when one failed — the put-back undoes exactly these, newest first. */
interface Done { renamed: boolean; copying: boolean; placed: boolean; liveJson: boolean }

const message = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause)).split('\n')[0] ?? ''
const stampOf = (at: Date): string => at.toISOString().replaceAll(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
const answers = (layout: MoveLayout, root: string) => (health: HealthAnswer | null): boolean =>
  typeof health?.code_root === 'string' && samePath(health.code_root, layout.liveRoot) && typeof health.data_root === 'string' && samePath(health.data_root, root)

function writeLiveJson(liveRoot: string, text: string): void {
  const file = path.join(liveRoot, LIVE_CONFIG_FILE)
  fs.writeFileSync(`${file}.tmp`, text) // `/live.json*` is ignored there: neither file makes hamrah-live dirty
  fs.renameSync(`${file}.tmp`, file)
}

async function startOn(root: string, layout: MoveLayout, effects: MoveEffects, waits: MoveWaits, log: (line: string) => void): Promise<boolean> {
  await effects.start(layout.liveRoot)
  const journal = await until(waits.journalMs, () => journalHealth(layout.journalPort), answers(layout, root))
  log(`  his journal  ${JSON.stringify(journal.value)}`)
  return journal.done
}

/**
 * Undo what was done, newest first, and start both on the old folder — and say which of three ways it ended. Each undo is
 * tried on its own (review m2): a copy a scanner still holds must not keep the old folder from getting its name back. The
 * start needs all three — `live.json` back, the old folder back, and a placed copy out of `hamrah-data`'s name
 * (`readLiveConfig` refuses the old folder while `hamrah-data` holds a journal, M1).
 */
async function putBack(plan: MovePlan, before: string, done: Done, layout: MoveLayout, effects: MoveEffects, files: MoveFiles, waits: MoveWaits, log: (line: string) => void): Promise<string[]> {
  const failed = `${plan.target}.failed-${stampOf(effects.now())}`
  const undo = async (what: string, step: () => Promise<void> | void): Promise<boolean> => {
    try {
      await step()
      log(`  put back   ${what}`)
      return true
    } catch (cause: unknown) {
      log(`  NOT put back: ${what} — ${message(cause)}`)
      return false
    }
  }
  const liveBack = !done.liveJson || await undo('live.json names the old folder again', () => { writeLiveJson(layout.liveRoot, before) })
  let copyAside = true // a stray `.copying` blocks nothing; a copy named `hamrah-data` blocks the old folder's start
  if (done.placed) copyAside = await undo(`the copy kept as ${failed}`, () => files.rename(plan.target, failed))
  else if (done.copying && fs.existsSync(plan.copying)) await undo(`the copy kept as ${failed}`, () => files.rename(plan.copying, failed))
  const folderBack = !done.renamed || await undo(`${plan.source} has its name again`, () => files.rename(plan.moved, plan.source))
  if (!liveBack || !copyAside || !folderBack) return putBackFailedReport(plan, layout)
  try {
    return (await startOn(plan.source, layout, effects, waits, log)) ? putBackSteps(plan) : putBackNotAnswering(plan, layout)
  } catch (cause: unknown) {
    log(`  the start failed: ${message(cause)}`)
    return putBackNotAnswering(plan, layout)
  }
}

async function copyAndPlace(plan: MovePlan, layout: MoveLayout, effects: MoveEffects, files: MoveFiles, done: Done, log: (line: string) => void): Promise<void> {
  const interrupted = (): void => { if (effects.interrupted()) throw new Error('interrupted (Ctrl+C or the window closed)') }
  const db = path.join(plan.source, 'hamrah.db')
  const checked = files.checkpoint(db)
  log(`  checkpoint  busy ${String(checked.busy)} · integrity_check: ${checked.integrity}`)
  if (checked.busy !== 0) throw new Error('the WAL checkpoint was blocked: something else has his journal open')
  if (checked.integrity !== 'ok') throw new Error(`integrity_check answered "${checked.integrity}" — his journal is not moved while it says so`)
  if (fs.existsSync(`${db}-wal`) && fs.statSync(`${db}-wal`).size > 0) throw new Error('hamrah.db-wal is not empty after the checkpoint')
  interrupted()
  await files.rename(plan.source, plan.moved)
  done.renamed = true
  log(`  renamed     ${plan.source} -> ${plan.moved}`)
  interrupted()
  done.copying = true
  files.copy(plan.moved, plan.copying)
  interrupted()
  const compared = compareTrees(plan.moved, plan.copying)
  if (compared.differences.length > 0) throw new Error(`the copy differs: ${compared.differences.slice(0, 5).join('; ')}`)
  log(`  copied      ${String(compared.files)} files, ${String(compared.bytes)} bytes · sizes and sha256: identical`)
  interrupted()
  await files.rename(plan.copying, plan.target)
  done.placed = true
  done.liveJson = true // set first: a write that fails half way is put back too
  writeLiveJson(layout.liveRoot, liveConfigText(plan.target))
  const read = readLiveConfig(layout.liveRoot)
  if (read === null || !samePath(read.data_root, plan.target)) throw new Error('live.json did not read back as naming the copy')
  log(`  live.json   names ${plan.target} (the old text: ${LIVE_CONFIG_FILE}.before-move)`)
  interrupted()
}

async function perform(plan: MovePlan, layout: MoveLayout, effects: MoveEffects, files: MoveFiles, waits: MoveWaits, log: (line: string) => void): Promise<number> {
  if (effects.interrupted()) { // Ctrl+C while the checks were read (review m1): nothing is stopped for it
    log('move — interrupted before anything was stopped. Nothing was stopped or changed.')
    return 1
  }
  const liveFile = path.join(layout.liveRoot, LIVE_CONFIG_FILE)
  const before = fs.readFileSync(liveFile, 'utf8')
  fs.writeFileSync(`${liveFile}.before-move`, before)
  const done: Done = { renamed: false, copying: false, placed: false, liveJson: false }
  try {
    log('move — stopping his journal and the connector')
    await effects.stop(layout.liveRoot)
    const freed = await until(waits.portsFreeMs, () => Promise.all(layout.stopPorts.map(portHeld)), (held) => held.every((one) => !one))
    if (!freed.done) throw new Error(`still held after the stop: ${layout.stopPorts.filter((_port, at) => freed.value[at]).join(', ')}`)
    await copyAndPlace(plan, layout, effects, files, done, log)
  } catch (cause: unknown) {
    log(`move — STOPPED BEFORE THE START: ${message(cause)}`)
    for (const line of await putBack(plan, before, done, layout, effects, files, waits, log)) log(line)
    return 1
  }
  log(`move — starting both from ${layout.liveRoot}`)
  let up = false
  try {
    up = await startOn(plan.target, layout, effects, waits, log)
  } catch (cause: unknown) {
    log(`  the start failed: ${message(cause)}`)
  }
  if (!up) {
    for (const line of notAnsweredReport(plan, layout)) log(line)
    return 1
  }
  const connector = await until(waits.connectorMs, () => effects.connectorOk(), (ok) => ok)
  if (!connector.done) {
    log('move — his journal runs on the new folder, but the connector does not answer. Start it:')
    log('    powershell -ExecutionPolicy Bypass -File scripts\\install-startup.ps1 -Connector -Start')
    return 1
  }
  log(`move — done: his journal is ${plan.target}`)
  log(`  ${plan.moved} is yours to delete, once you have opened yesterday's cards and a screenshot.`)
  return 0
}

export async function moveData(request: { readonly check: boolean }, layout: MoveLayout, gather: () => Promise<MoveFacts>, effects: MoveEffects, files: MoveFiles, log: (line: string) => void, waits: MoveWaits = MOVE_WAITS): Promise<number> {
  log(`move — his journal into ${layout.target}`)
  const decision = decideMove(await gather(), layout)
  if (decision.verdict === 'done') { log(decision.line); return 0 }
  if (decision.verdict === 'refused') {
    log('move — REFUSED:')
    for (const refusal of decision.refusals) log(`  - ${refusal}`)
    log('  Nothing was stopped or changed.')
    return 1
  }
  const { plan } = decision
  log(`  from       ${plan.source}   (${String(plan.bytes)} bytes)`)
  log(`  to         ${plan.target}`)
  log(`  old folder renamed ${plan.moved} — kept for you to delete`)
  if (request.check) { log('move — checked only (-Check): nothing was stopped or changed.'); return 0 }
  return perform(plan, layout, effects, files, waits, log)
}
