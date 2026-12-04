import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { CHIME_RATE, chimeWav } from '../../shared/sound/chime.ts'

/**
 * **The journal's own chime is a WAV that `SoundPlayer` plays** (DESK-NOTIFY-1 part B, D-1095) — the RIFF/PCM header (mono,
 * 16-bit, 22 050 Hz) and the length of two 180 ms notes; nothing more (the plan's scope-warden cut 12). His ear judges the
 * sound itself (hand test H1).
 */
describe('the chime', () => {
  const bytes = chimeWav()
  const view = new DataView(bytes.buffer)
  const text = (at: number): string => String.fromCharCode(...bytes.slice(at, at + 4))

  it('is a RIFF/WAVE file of PCM, mono, 16-bit, 22 050 Hz', () => {
    expect([text(0), text(8), text(12), text(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data'])
    expect({
      riff: view.getUint32(4, true), fmt: view.getUint32(16, true), format: view.getUint16(20, true), channels: view.getUint16(22, true),
      rate: view.getUint32(24, true), perSecond: view.getUint32(28, true), align: view.getUint16(32, true), bits: view.getUint16(34, true),
    }).toEqual({ riff: bytes.length - 8, fmt: 16, format: 1, channels: 1, rate: CHIME_RATE, perSecond: CHIME_RATE * 2, align: 2, bits: 16 })
  })

  it('holds two notes of 180 ms — about 16 KB — and is the same bytes every time', () => {
    const samples = 2 * Math.round(CHIME_RATE * 0.18)
    expect(view.getUint32(40, true)).toBe(samples * 2)
    expect(bytes.length).toBe(44 + samples * 2)
    expect(chimeWav()).toEqual(bytes)
  })

  // DESK-NOTIFY-1B item 6 (D-1137): moved to `shared/sound/` so the page plays the same sound as a voice's test — the very
  // bytes the window played before the move (15 920, hashed at a81b6af5), so his ear's hand test H1 still holds.
  it('is byte for byte the chime of before its move to shared/sound', () => {
    expect([bytes.length, createHash('sha256').update(bytes).digest('hex')]).toEqual([15_920, 'ac6cd3c709b4dddfaceab60c8593f287a54c2e748e22fe5c3fa0e834b4a1b29d'])
  })
})
