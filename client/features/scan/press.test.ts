import { describe, expect, it } from 'vitest'

import { SCAN_CONSENT_VERSION } from '../../../shared/scan/consent.ts'
import type { ScanSwitchView } from '../../../shared/scan/switch.ts'
import { pressAnswerOf } from './api.ts'
import { afterPress, pressFor } from './press.ts'

/**
 * **A press of «تصویر بازار»'s switch** (SCAN-1 commit 5, D-1195; the reviewer's MINOR 3 on the plan): a ticked box presses
 * OFF and sends nothing else; an unticked one consents to the line on the screen (its version) and to **the folder the screen
 * showed** — never the folder he consented to before, which may have moved. A refused press reads the switch again and keeps
 * nothing it pressed.
 */
const SHOWN = 'C:\\Forex Trading\\journal-exports\\scan'
const EARLIER = 'D:\\Exports\\scan'

const ON: ScanSwitchView = {
  enabled: true, writes: true, consent_version: 1, consented_at: '2026-12-15T11:40:00.000Z', consented_folder: SHOWN, current_version: 1, folder: SHOWN,
}
/** On before, for a folder that is no longer the one shown: drawn off by the journal. */
const MOVED: ScanSwitchView = { ...ON, enabled: false, consented_folder: EARLIER }

describe('what a press sends', () => {
  it('a ticked box: OFF, and nothing else', () => {
    expect(pressFor(ON)).toStrictEqual({ writes: false })
  })

  it('an unticked box: ON, with the line’s version on this screen and the folder this screen showed', () => {
    expect(pressFor({ ...ON, enabled: false, writes: false, consented_folder: null, consent_version: null, consented_at: null }))
      .toStrictEqual({ writes: true, consent_version: SCAN_CONSENT_VERSION, folder: SHOWN })
  })

  it('a moved folder: the folder shown now, never the one consented to before', () => {
    expect(pressFor(MOVED)).toStrictEqual({ writes: true, consent_version: SCAN_CONSENT_VERSION, folder: SHOWN })
  })

  it('no folder to write to: nothing is sent', () => {
    expect(pressFor({ ...MOVED, folder: null })).toBeNull()
  })
})

describe('after the journal answered', () => {
  it('stored: the switch as the journal holds it', () => {
    expect(afterPress({ state: 'stored', view: ON })).toStrictEqual({ view: ON, said: null, failed: false })
  })

  it('a moved folder or no folder: said under the switch, and read again — the pressed view is never kept', () => {
    expect(afterPress({ state: 'refused', refused: 'FOLDER' })).toStrictEqual({ view: null, said: 'FOLDER', failed: false })
    expect(afterPress({ state: 'refused', refused: 'NO_FOLDER' })).toStrictEqual({ view: null, said: 'NO_FOLDER', failed: false })
  })

  it('a line older than the journal’s: the save error, and read again', () => {
    expect(afterPress({ state: 'refused', refused: 'CONSENT_VERSION' })).toStrictEqual({ view: null, said: null, failed: true })
  })
})

describe('the answer as it arrives', () => {
  const json = (body: unknown, status: number): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

  it('200: the switch as stored', async () => {
    expect(await pressAnswerOf(json(ON, 200))).toStrictEqual({ state: 'stored', view: ON })
  })

  it('409: each refusal by its code — the body carries no sentence', async () => {
    for (const refused of ['CONSENT_VERSION', 'NO_FOLDER', 'FOLDER'] as const) {
      expect(await pressAnswerOf(json(refused === 'FOLDER' ? { refused, folder: SHOWN } : { refused }, 409))).toStrictEqual({ state: 'refused', refused })
    }
  })

  it('anything else throws, as every read says it', async () => {
    await expect(pressAnswerOf(json({ error: 'not found' }, 404))).rejects.toThrow('not found')
    await expect(pressAnswerOf(json({ refused: 'SOMETHING_ELSE' }, 409))).rejects.toThrow()
  })
})
