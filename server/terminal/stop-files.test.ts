import { describe, expect, it } from 'vitest'

import { createStopFileSource } from './stop-files.ts'

/**
 * **The stop files' reads: anything but a well-formed answer is "not read"** (day 23C-2). A 404 is what a connector
 * from before 23C-1 answers; read as "no files", it would let the log stand in for the recorder (D-373).
 */

const answering = (status: number, body: unknown): typeof fetch =>
  () => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
const FILES = { files: [{ name: 'events-53196379-20261008.csv', text: '#hamrah-events v1\r\n' }, { name: 'events-53196379-20261009.csv', unreadable: true }] }

describe('readRecorderFiles', () => {
  it('hands over the files as the connector listed them, an unreadable one included', async () => {
    expect(await createStopFileSource('http://x', answering(200, FILES)).readRecorderFiles(53_196_379)).toEqual(FILES.files)
  })

  it.each([
    ['a 404 from an older connector', answering(404, { ok: false, error: 'unknown path /recorder-events' })],
    ['a body of another shape', answering(200, { files: [{ name: 'events.csv' }] })],
    ['no connector at all', (() => Promise.reject(new TypeError('fetch failed')))],
  ])('is not read on %s', async (_label, fetchImpl) => {
    expect(await createStopFileSource('http://x', fetchImpl).readRecorderFiles(53_196_379)).toBeNull()
  })
})

describe('readTerminalLog', () => {
  it('hands over the lines of a log that was read', async () => {
    const lines = ["PI\t0\t14:02:59.825\tTrades\t'53196379': modify #385779063 buy 0.05 XAUUSD sl: 0.00, tp: 0.00 -> sl: 4152.94, tp: 4158.20"]
    expect(await createStopFileSource('http://x', answering(200, { state: 'present', lines })).readTerminalLog(53_196_379, '20261006')).toEqual(lines)
  })

  it.each(['absent', 'unreadable'])('is null when the log is %s', async (state) => {
    expect(await createStopFileSource('http://x', answering(200, { state })).readTerminalLog(53_196_379, '20261006')).toBeNull()
  })
})
