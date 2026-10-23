import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { parseReader } from '../../shared/live-guard/notify/queue-line.ts'
import { ROOT } from '../../shared/source-files.ts'
import { recorderEvents } from '../../shared/stops/recorder-file.ts'
import { brokerUnix, writeBarDay, type BarDay } from '../test-support/bar-day.ts'
import { startTestReplay, type TestReplay } from '../test-support/replay.ts'
import { RecorderAnswerSchema } from '../terminal/stop-files.ts'
import { readRecording } from './recording.ts'

/**
 * **The fake recorder writes HamrahRecorder.mq5's files, and the journal's own readers read them** (SIM-R1…R5,
 * D-731): the same names, the same bytes (ASCII, CRLF, no BOM), the state at T and nothing later, in the SIM folder.
 */

const FIXTURE = join(ROOT, 'server', 'sim', 'fixtures', '2026-10-23.jsonl')
const bytes = (folder: string, name: string): Buffer => readFileSync(join(folder, name))

/** A heartbeat exactly as the EA writes one: `v1,<GMT unix>` and CRLF — `notify-reader-96440.csv` read 2026-10-23. */
const REAL_HEARTBEAT = Buffer.from('v1,1792754445\r\n', 'ascii')

describe('on a bar-file day', () => {
  let day: BarDay
  let replay: TestReplay

  beforeAll(async () => {
    day = writeBarDay([{ time: brokerUnix('2026-10-21T01:05:00'), open: 402_000, high: 402_100, low: 401_900, close: 402_050, spread: 16 }], '2026-10-21')
    replay = await startTestReplay({ config: day.config })
  })
  afterAll(async () => { await replay.close(); day.remove() })

  it('writes the heartbeat at the simulated GMT, in the EA’s own bytes (SIM-R3)', async () => {
    const { t } = await replay.control({ op: 'step' })
    const heartbeat = bytes(replay.recorderFolder, 'notify-reader-10000001.csv')
    expect(heartbeat.toString('ascii')).toBe(`v1,${String(t - 180 * 60)}\r\n`)
    expect(heartbeat.length).toBe(REAL_HEARTBEAT.length)
    expect(heartbeat.toString('ascii').replace(/,[0-9]+/, ',')).toBe(REAL_HEARTBEAT.toString('ascii').replace(/,[0-9]+/, ','))
    expect(parseReader(heartbeat.toString('latin1'))).toBe(t - 180 * 60)
  })

  it('writes no calendar, no event file and no picture — absent is what is true of a historical day (SIM-R2, R1, R5)', () => {
    expect(readdirSync(replay.recorderFolder)).toEqual(['notify-reader-10000001.csv'])
  })
})

describe('on a recorded day', () => {
  const exchanges = readRecording(readFileSync(FIXTURE, 'utf8'))
  const recorded = exchanges.filter((exchange) => exchange.path === '/recorder-events' && exchange.status === 200)
  let replay: TestReplay

  beforeAll(async () => { replay = await startTestReplay({ tape: FIXTURE }) })
  afterAll(async () => { await replay.close() })

  it('holds the recorder’s event files byte for byte as the real recorder wrote them by T, and the journal reads them (SIM-R1)', async () => {
    const first = recorded[0]
    expect(first).toBeDefined()
    await replay.setClock(first?.clock_unix ?? 0)
    const files = RecorderAnswerSchema.parse(JSON.parse(first?.body ?? '{}')).files
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      if (!('text' in file)) throw new Error(`${file.name} was unreadable in the recording`)
      expect(bytes(replay.recorderFolder, file.name).equals(Buffer.from(file.text, 'ascii')), file.name).toBe(true)
      expect(recorderEvents(file.text).length, file.name).toBeGreaterThan(0)
    }
  })

  it('sent back before the first answer, removes what the recorder had not written yet', async () => {
    await replay.setClock(exchanges[0]?.clock_unix ?? 0)
    expect(readdirSync(replay.recorderFolder)).toEqual(['notify-reader-10000001.csv'])
  })
})
