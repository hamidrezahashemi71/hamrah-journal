import path from 'node:path'

import { LIVE_CONFIG_FILE } from '../db/live-config.ts'
import type { MoveLayout, MovePlan } from './move-data-plan.ts'

/**
 * **What the move says when it did not finish** (item 00, D-973) — pure text, so each way back is tested as text. The
 * commands are his to run, from `hamrah-journal`, as the release's are (`release-messages.ts`).
 */
const INSTALL = 'powershell -ExecutionPolicy Bypass -File scripts\\install-startup.ps1'
const bar = '  ' + '='.repeat(72)

/** The put-back ran and his journal answered from the old folder: nothing changed. */
export function putBackSteps(plan: MovePlan): string[] {
  return [
    `  Put back: his journal is ${plan.source} again, and answers. live.json names it, as before.`,
    `  Nothing was deleted. A copy, if one was made, is kept as ${path.basename(plan.target)}.failed-… beside it — yours to delete.`,
  ]
}

/** Every file is back as it was, but his journal did not answer from the old folder in time. */
export function putBackNotAnswering(plan: MovePlan, layout: MoveLayout): string[] {
  return [
    `  Put back: live.json names ${plan.source} again and the folder has its name, but his journal did not answer on ${String(layout.journalPort)}.`,
    `  Why: ${path.join(layout.liveRoot, 'logs', 'journal-server.log')}. Start it: ${INSTALL} -Start`,
  ]
}

/** The put-back itself failed: the state is mixed, and the steps are his, by hand, in order. */
export function putBackFailedReport(plan: MovePlan, layout: MoveLayout): string[] {
  const live = path.join(layout.liveRoot, LIVE_CONFIG_FILE)
  return [
    '', bar, '  HIS JOURNAL IS STOPPED — the move failed, and putting it back failed too.', bar,
    '  By hand, in this order (nothing has been deleted):',
    `    1. if ${plan.moved} exists, rename it back to ${plan.source}`,
    `    2. copy ${live}.before-move over ${live}`,
    `    3. if ${plan.target} or ${plan.copying} exists, rename it to ${path.basename(plan.target)}.failed-<anything>`,
    `    4. ${INSTALL} -Start`,
  ]
}

/** After the start: the move is done on disk, and his journal did not answer from the new folder in time. */
export function notAnsweredReport(plan: MovePlan, layout: MoveLayout): string[] {
  const live = path.join(layout.liveRoot, LIVE_CONFIG_FILE)
  return [
    '', bar, `  HIS JOURNAL DID NOT ANSWER from ${plan.target} — nothing was put back after the start.`, bar,
    `  On disk the move is done: live.json names ${plan.target}, the copy was identical, the old folder is ${plan.moved}.`,
    `  If his journal comes up now it serves ${plan.target}, which is right. Why it did not: ${path.join(layout.liveRoot, 'logs', 'journal-server.log')}`,
    '  The way back to the old folder (scripts\\README.md, "Moving the data"), in this order:',
    `    1. ${INSTALL} -Stop`,
    `    2. rename ${plan.target} to ${path.basename(plan.target)}.failed-<anything>`,
    `    3. if ${plan.source} exists (a pnpm dev made it), rename it to ${path.basename(plan.source)}.moved-dev-<anything>; then ${plan.moved} back to ${plan.source}`,
    `    4. copy ${live}.before-move over ${live}`,
    `    5. ${INSTALL} -Start`,
    '  Anything written in the new folder since stays in the renamed copy.',
  ]
}
