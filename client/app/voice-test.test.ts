import { describe, expect, it } from 'vitest'

import { chimeWav } from '../../shared/sound/chime.ts'
import { isVoiceTest, playWavSoftly, TEST_SOFTLY, type SoundOut } from './voiceTest.ts'

/**
 * **A voice's test** (DESK-NOTIFY-1B item 6, D-1137): only a press that turns a voice ON is a test; the player hands the voice's
 * own bytes to Web Audio through one gain at `TEST_SOFTLY`, starts them once and closes the context when they end — and a
 * browser that refuses plays nothing and throws nothing.
 */
interface Heard { gain: number | null; started: number; closed: number; decoded: number }

function fakeOut(decode: 'ok' | 'refused' = 'ok'): { readonly open: () => SoundOut; readonly heard: Heard } {
  const heard: Heard = { gain: null, started: 0, closed: 0, decoded: 0 }
  const gainNode = { gain: { value: 1 }, connect: () => undefined }
  const out = {
    destination: {},
    createGain: () => gainNode,
    createBufferSource: () => {
      const source = {
        buffer: null as unknown, onended: null as (() => void) | null,
        connect: (node: typeof gainNode) => { heard.gain = node.gain.value },
        start: () => { heard.started += 1; source.onended?.() },
      }
      return source
    },
    decodeAudioData: (bytes: ArrayBuffer) => {
      heard.decoded = bytes.byteLength
      return decode === 'ok' ? Promise.resolve({}) : Promise.reject(new Error('not audio'))
    },
    close: () => { heard.closed += 1; return Promise.resolve() },
  }
  return { open: () => out as unknown as SoundOut, heard }
}

const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0) })

describe('a voice’s test', () => {
  it('is a press that turns the voice on — never one that turns it off, nor one that leaves it as it was', () => {
    expect([isVoiceTest(false, true), isVoiceTest(true, false), isVoiceTest(true, true), isVoiceTest(false, false)]).toEqual([true, false, false, false])
  })

  it('plays the voice’s own bytes once, at half loudness, and closes when they end', async () => {
    const { open, heard } = fakeOut()
    playWavSoftly(chimeWav(), open)
    await settle()
    expect(heard).toEqual({ gain: TEST_SOFTLY, started: 1, closed: 1, decoded: chimeWav().length })
    expect(TEST_SOFTLY).toBe(0.5)
  })

  it('a browser that will not decode or will not open plays nothing, throws nothing', async () => {
    const { open, heard } = fakeOut('refused')
    playWavSoftly(chimeWav(), open)
    await settle()
    expect([heard.started, heard.closed]).toEqual([0, 1])
    expect(() => { playWavSoftly(chimeWav(), () => { throw new Error('no audio') }) }).not.toThrow()
  })
})
