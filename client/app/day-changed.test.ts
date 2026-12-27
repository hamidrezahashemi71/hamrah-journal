import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **Every write the client makes says so on the bus** (UX-7 item 4, D-845) — so no caller can forget to re-read, and no
 * write needs a page reload to be seen. A function that sends a POST, PUT, PATCH or DELETE calls `announceDayChanged()`
 * itself, or is named below with why it changes nothing the day view reads. Read by function: each top-level
 * declaration up to the next.
 *
 * Red-proof, against this file alone: the announce taken out of `createCard` — that function named red.
 */
const WRITE = /\.\$(?:post|put|patch|delete)\(|method: '(?:POST|PUT|PATCH|DELETE)'/
const DECLARATION = /^(?:export )?(?:(?:async )?function (\w+)|const (\w+) = (?:async )?\()/gm

/** `file#function` → why it may write without announcing. Each a read sent as a POST, or a write of nothing the day view shows. */
const QUIET: Readonly<Record<string, string | undefined>> = {
  'client/features/ai-chat/api.ts#askAi': 'a stream of an answer — the chat’s own thread re-reads; it writes no card',
  'client/features/play-bulk/api.ts#readPreview': 'a read sent as a POST: what a bulk change of plays would do (SETUP-BULK-1), nothing written',
  'client/features/plan-build/api.ts#readPlanBuild': 'a read sent as a POST: the facts of one press, nothing written',
  'client/features/plan-executor/api.ts#readPlanGates': 'a read sent as a POST: the plan form’s live rows (PLAN-2), nothing written',
  'client/features/missed-plan/api.ts#readVerdict': 'a read sent as a POST: what MetaTrader’s bars say of a missed plan, nothing written',
  'client/features/terminal/checklist/api.ts#setAsideDeal': 'kept in the server’s memory only (D-832); the checklist re-reads itself',
  'client/features/settings/telegram/api.ts#testTelegram': 'sends a test message; nothing is stored',
  'client/features/settings/telegram/api.ts#reportAppLanguage': 'the language the page shows, for Telegram’s words — nothing the day view reads',
  'client/features/day-review/api.ts#exportForAi': 'writes the AI package folder outside the journal; the day is unchanged',
  'client/features/day-review/api.ts#openExportFolder': 'opens a folder in Explorer',
  'client/features/signals/api.ts#saveShadowCsv': 'writes the shadow signals’ CSV into the folder he picked, outside the journal (SIG-HIST-1, D-1076); the day is unchanged',
  'client/features/stats/api.ts#saveCsv': 'writes the analytics CSVs into the folder he picked, outside the journal (STATS-1A); the day is unchanged',
  'client/features/stats/api.ts#exportWeek': 'writes the AI package and stats.md outside the journal (STATS-1A); the day is unchanged',
  'client/features/sim-switch/api.ts#post': 'the simulator engine’s transport (start, stop, heartbeat, day): files under the SIM root, nothing of this journal’s day',
  'client/features/sim-switch/api.ts#saveSimSettings': 'sim.json under the SIM root; the simulator’s own page restarts on it',
  'client/features/sim-switch/api.ts#saveSimPacks': 'packs.json under the SIM root',
  'client/features/sim/simClock.ts#controlSim': 'the replay’s clock: the simulator’s page follows it on its own channel (`hamrah-sim-clock`)',
  'client/features/tips/api.ts#lookTips': 'sent only when a tip is due, and answers the tip it shows; announcing would make the day read again (MENTOR-1B)',
  'client/features/tips/api.ts#reviewLook': 'the review’s look, the same: it answers the tip it shows',
  'client/features/note-editor/api.ts#autosaveNote': 'the #note editor’s autosave, every half a minute behind the open editor (NOTE-1A); its seal — a patch on Ctrl+S or close — announces, and the day re-reads then',
  'client/features/plan-chart/api.ts#savePlanChartSettings': 'plan-chart.json beside the journal, a preference of this machine read at a plan’s first save; nothing the day view reads (D-1051)',
  'client/features/tips/api.ts#saveTipSettings':'tips.json beside the journal, a preference of this machine; nothing the day view reads',
  'client/features/sim/simClock.ts#tradeSim': 'the replay opens a position; the guard records it and its poll announces (`guardChangeOf`)',
  'client/features/plan-lines/chartApi.ts#saveIndicator': 'his overrides of the indicator’s display — chart-indicator.json beside the journal and the settings files (CHART-1, D-1134); nothing the day view reads, and «اندیکاتور» reads itself again',
  'client/features/plan-lines/chartApi.ts#writeLevels': 'his chart levels — their own table and file (CHART-1, D-1133); nothing the day view reads, and «سطوح» reads itself again',
  'client/features/plan-lapse/api.ts#pingLapseHold': 'his screen telling the server a plan is in front of him, every 20 s (UX-11A2, D-1037) — kept in memory, nothing the day view reads',
  'client/features/scan/api.ts#pressScanSwitch': 'one account’s switch of «تصویر بازار» and his consent — its own table (SCAN-1, D-1195); nothing the day view reads, and the block draws the answer itself',
  'client/features/scan/doors/api.ts#pressPlanDoor': 'one door of «پلن از چت» and his consent — its own table (SCAN-2, D-1263); nothing the day view reads, and the block draws the answer itself',
  'client/features/scan/inbox/api.ts#setAside': '«کنار گذاشتن» on a plan file’s row — `plan_inbox` alone (SCAN-2, D-1271), no card; the rows read themselves again',
  'client/features/mt-read/api.ts#askReadNow': '«خواندن دوباره»: asks the guard for a whole read at its next tick (GUARD-READ-1, D-1147) — a count in the guard’s memory, no row; what the read finds comes back on the guard’s own poll, which announces (`guardChangeOf`)',
}

function writersOf(path: string): { name: string; announces: boolean }[] {
  const text = readFileSync(join(ROOT, path), 'utf8')
  const starts = [...text.matchAll(DECLARATION)].map((match) => ({ name: match[1] ?? match[2] ?? '', at: match.index }))
  return starts.flatMap((start, index) => {
    const body = text.slice(start.at, starts[index + 1]?.at ?? text.length)
    return WRITE.test(body) ? [{ name: start.name, announces: body.includes('announceDayChanged()') || body.includes('announced(') }] : []
  })
}

const FILES = sourceFilesUnder('client').filter((path) => !path.endsWith('.test.ts'))

describe('the write bus', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('reads a real tree, so an empty parse cannot pass', () => {
    expect(FILES.flatMap((path) => writersOf(path)).length).toBeGreaterThan(40)
  }, 60_000)

  it('every client write announces itself, or is named here with its reason', () => {
    const silent = FILES.flatMap((path) => writersOf(path).filter((writer) => !writer.announces && QUIET[`${path}#${writer.name}`] === undefined).map((writer) => `${path}#${writer.name}`))
    expect(silent).toEqual([])
  }, 60_000)

  it('names no function that does not write, and none that announces anyway', () => {
    const writers = new Map<string, boolean>(FILES.flatMap((path) => writersOf(path).map((writer) => [`${path}#${writer.name}`, writer.announces] as const)))
    expect(Object.keys(QUIET).filter((key) => writers.get(key) !== false)).toEqual([])
  }, 60_000)
})
