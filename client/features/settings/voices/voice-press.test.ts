import { describe, expect, it } from 'vitest'

import type { VoiceSettings } from '../../../../shared/schemas/voice-settings.ts'
import { playChimeSoftly, playEndSoftly } from '../../../app/voiceTest.ts'
import { pressVoice, voiceTestFor } from './voicePress.ts'

/**
 * **A voice's speaker in Settings, pressed** (DESK-NOTIFY-1B item 6, D-1137): the fill's chime is its test — not in the
 * simulator, whose journal has no desktop window; the signal's window is silent. The test plays only once the journal has said
 * the voice is ON: a press that turns it off, a write that did not arrive, or one that came back still off, plays nothing.
 */
const OFF: VoiceSettings = { signal_notice: 0, fill_sound: 0, order_end_sound: 0 }
const ON: VoiceSettings = { signal_notice: 0, fill_sound: 1, order_end_sound: 0 }

describe('what a voice plays as its test', () => {
  it('the fill’s chime on a working account; nothing in the simulator; nothing for the signal’s silent window', () => {
    for (const type of ['DEMO', 'LIVE', 'PROP'] as const) expect(voiceTestFor('fill_sound', type)).toBe(playChimeSoftly)
    expect(voiceTestFor('fill_sound', 'SIM')).toBeNull()
    // ORDER-END-1 part 2 (D-1138): an order's end plays its own sound, never the fill's chime; none in the simulator either.
    for (const type of ['DEMO', 'LIVE', 'PROP'] as const) expect(voiceTestFor('order_end_sound', type)).toBe(playEndSoftly)
    expect(voiceTestFor('order_end_sound', 'SIM')).toBeNull()
    expect(voiceTestFor('signal_notice', 'LIVE')).toBeNull()
  })
})

describe('a press', () => {
  const counted = () => {
    const played: string[] = []
    return { played, test: () => { played.push('test') } }
  }

  it('off → on: written first, then the test once', async () => {
    const { played, test } = counted()
    const writes: boolean[] = []
    const stored = await pressVoice(OFF, 'fill_sound', (on) => { writes.push(on); played.push('write'); return Promise.resolve(ON) }, test)
    expect([stored, writes, played]).toEqual([ON, [true], ['write', 'test']])
  })

  it('on → off: written, no test', async () => {
    const { played, test } = counted()
    const writes: boolean[] = []
    expect(await pressVoice(ON, 'fill_sound', (on) => { writes.push(on); return Promise.resolve(OFF) }, test)).toEqual(OFF)
    expect([writes, played]).toEqual([[false], []])
  })

  it('a write that did not arrive, or came back still off, plays nothing', async () => {
    const { played, test } = counted()
    await expect(pressVoice(OFF, 'fill_sound', () => Promise.reject(new Error('offline')), test)).rejects.toThrow('offline')
    expect(await pressVoice(OFF, 'fill_sound', () => Promise.resolve(OFF), test)).toEqual(OFF)
    expect(played).toEqual([])
  })

  it('no test to play (the simulator) — still written', async () => {
    expect(await pressVoice(OFF, 'fill_sound', () => Promise.resolve(ON), null)).toEqual(ON)
  })
})
