import path from 'node:path'

import type { ReleaseLayout } from './layout.ts'
import type { ReleasePlan } from './release-plan.ts'

/**
 * **What a release says when it fails after the stop** (DEPLOY-1, D-971) — the one moment his journal is down because
 * of it. Pure: the stage reached, the plan and the image decide every line, so each way back is tested as text.
 *
 * Rollback is documented, never automated (the owner's brief): the report names the command and the image, and he runs
 * them. A first release's way back is the old arrangement itself — `live.json` set aside, the shortcuts re-pointed at the
 * development tree by its own `install-startup.ps1`.
 */
export type Stage = 'stop' | 'checkout' | 'install' | 'build' | 'migrate' | 'start' | 'health'

const RELEASE = 'powershell -ExecutionPolicy Bypass -File scripts\\release.ps1'
const INSTALL = 'powershell -ExecutionPolicy Bypass -File scripts\\install-startup.ps1'

export interface StoppedFacts {
  readonly stage: Stage
  readonly plan: ReleasePlan
  readonly layout: ReleaseLayout
  /** The pre-migration image `db:migrate` named, or null when none was taken (or none named). */
  readonly image: string | null
  readonly cause: unknown
}

function firstWayBack(layout: ReleaseLayout): string[] {
  return [
    '  The way back to how it ran before this release (from the development folder, hamrah-journal):',
    `    1. rename ${path.join(layout.liveRoot, 'live.json')} to live.json.off`,
    `    2. ${INSTALL}`,
    '       — it re-points both shortcuts at hamrah-journal and starts both from there, as before DEPLOY-1.',
  ]
}

function putImageBack(image: string | null, layout: ReleaseLayout): string[] {
  if (image === null) return []
  return [
    `    first put the image back (scripts\\README.md, "Going back") — anything written since the release is lost with it:`,
    `      ${INSTALL} -Stop   (it may be up: a slow start can still come up after this report)`,
    `      move hamrah.db, hamrah.db-wal and hamrah.db-shm out of ${layout.dataRoot} (keep them)`,
    `      copy every hamrah.db* file of ${image} into it — then:`,
  ]
}

export function stoppedReport({ stage, plan, layout, image, cause }: StoppedFacts): string[] {
  // The first line: a failed db:migrate's error carries its whole output, already printed above as it ran.
  const why = (cause instanceof Error ? cause.message : String(cause)).split('\n')[0] ?? ''
  const banner = stage === 'health' ? 'HIS JOURNAL IS NOT RUNNING THE RELEASE' : 'HIS JOURNAL IS STOPPED'
  const lines = ['', '  ' + '='.repeat(72), `  ${banner} — the ${stage} step failed: ${why}`, '  ' + '='.repeat(72)]

  if (stage === 'stop') lines.push('  Nothing was checked out and nothing was migrated.')
  if (stage === 'checkout' || stage === 'install' || stage === 'build') lines.push(`  ${layout.liveRoot} is at (or part way to) ${plan.sha}. Nothing was migrated.`)
  if (stage === 'migrate') {
    lines.push('  db:migrate failed. Each migration is its own transaction: the journal holds those before the one that failed.')
    lines.push(`  The image taken before any of them: ${image ?? 'none was named in its output — read it above'}`)
  }
  if (stage === 'start' || stage === 'health') {
    lines.push(`  ${layout.liveRoot} is at ${plan.sha}${plan.pending.length > 0 ? `, and the journal was migrated to it (image ${image ?? 'named above'})` : ''}.`)
    lines.push(`  Why it did not come up: ${path.join(layout.liveRoot, 'logs', 'journal-server.log')}`)
  }

  if (plan.first) {
    if (stage === 'migrate' || stage === 'start' || stage === 'health') lines.push(...putImageBack(image, layout))
    lines.push(...firstWayBack(layout))
    return lines
  }
  if (stage === 'stop') {
    lines.push('  Start both again as they were:', `    ${INSTALL} -Start`)
    return lines
  }
  lines.push('  The way back to the commit that ran before (from the development folder, hamrah-journal):')
  if (stage === 'migrate' || stage === 'start' || stage === 'health') lines.push(...putImageBack(image, layout))
  lines.push(`    ${RELEASE} ${plan.from ?? '<the commit that ran before>'}${plan.from === null ? '' : ' -AllowOpenPositions'}`)
  return lines
}
