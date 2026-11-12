import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { autosaveSecondsOf, sameNoteText, startAutosave, type AutosaveOutcome, type AutosaveStatus } from './autosave.ts'
import type { NoteText } from './doc.ts'

/**
 * **The autosave's clock and decisions** (NOTE-1A, the brief's item 2), under fake timers. Red-proofs, each against this
 * file alone: the unchanged check dropped (the "nothing to write" case red); a 409 not stopping it (the stopped case red);
 * the interval taken as minutes (the interval case red).
 */
const text = (body: string): NoteText => ({ body, body_marks: null, body_blocks: null })

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

function harness(seconds: number, outcomes: AutosaveOutcome[]) {
  const state = { cardId: 'n1' as string | null, text: text('a'), written: text('a'), paused: false }
  const writes: { body: string; expected: string }[] = []
  const statuses: AutosaveStatus['state'][] = []
  const run = startAutosave({
    seconds,
    current: () => state,
    write: (_id, sent, expected) => {
      writes.push({ body: sent.body, expected: expected.body })
      return Promise.resolve(outcomes.shift() ?? { outcome: 'saved', updatedAt: '2026-11-12T10:00:00+03:30' })
    },
    onWritten: (sent) => { state.written = sent },
    onStatus: (status) => { statuses.push(status.state) },
    now: () => new Date(),
  })
  return { state, writes, statuses, stop: run.stop, idle: run.idle }
}

describe('the autosave clock', () => {
  it('writes on the interval the setting names, only what changed, over what it last wrote', async () => {
    const run = harness(30, [])
    run.state.text = text('ab')
    await vi.advanceTimersByTimeAsync(29_000)
    expect(run.writes).toEqual([])
    await vi.advanceTimersByTimeAsync(1_000)
    expect(run.writes).toEqual([{ body: 'ab', expected: 'a' }])
    expect(run.statuses).toEqual(['saved'])
    // Nothing to write: the next tick writes nothing.
    await vi.advanceTimersByTimeAsync(30_000)
    expect(run.writes).toHaveLength(1)
    run.state.text = text('abc')
    await vi.advanceTimersByTimeAsync(30_000)
    expect(run.writes.at(-1)).toEqual({ body: 'abc', expected: 'ab' })
    run.stop()
  })

  it('writes nothing for a note not yet saved — R4: a new note autosaves after its first save', async () => {
    const run = harness(15, [])
    run.state.cardId = null
    run.state.text = text('new words')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(run.writes).toEqual([])
    run.stop()
  })

  it('stops for good when the server holds another text, and tries again after any other failure', async () => {
    const failed = harness(15, [{ outcome: 'failed' }])
    failed.state.text = text('ab')
    await vi.advanceTimersByTimeAsync(15_000)
    await vi.advanceTimersByTimeAsync(15_000)
    expect(failed.statuses).toEqual(['failed', 'saved'])
    failed.stop()

    const changed = harness(15, [{ outcome: 'changed' }])
    changed.state.text = text('ab')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(changed.writes).toHaveLength(1)
    expect(changed.statuses).toEqual(['stopped'])
  })

  it('writes nothing while a save is in flight, and a save can wait for the write in flight (m3)', async () => {
    const run = harness(15, [])
    run.state.text = text('ab')
    run.state.paused = true
    await vi.advanceTimersByTimeAsync(30_000)
    expect(run.writes).toEqual([])
    run.state.paused = false
    await vi.advanceTimersByTimeAsync(15_000)
    expect(run.writes).toHaveLength(1)
    let settled = false
    run.state.text = text('abc')
    await vi.advanceTimersByTimeAsync(15_000)
    void run.idle().then(() => { settled = true })
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).toBe(true)
    run.stop()
  })

  it('reads the setting as one of its four choices, 30 s when unset or unknown', () => {
    expect([autosaveSecondsOf('15'), autosaveSecondsOf('120'), autosaveSecondsOf(null), autosaveSecondsOf('7')]).toEqual([15, 120, 30, 30])
  })

  it('compares texts as stored — the same marks in another key order are the same text', () => {
    expect(sameNoteText({ body: 'a', body_marks: [{ start: 0, end: 1, tone: 'rust', bold: true }], body_blocks: null },
      { body: 'a', body_marks: [{ bold: true, tone: 'rust', start: 0, end: 1 }], body_blocks: [] })).toBe(true)
    expect(sameNoteText(text('a'), text('a '))).toBe(false)
  })
})
