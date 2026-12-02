import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT } from '../../shared/source-files.ts'

/**
 * **What a pause never silences** (PAUSE-1 §2.9, ruled 2026-11-25 15:42: "the fill's sound still plays; the mentor's tips keep
 * their own rule"; D-1125). Nothing is built for them — so nothing may come to read a pause by accident: the fill's voice
 * (D-1098) and the tips' look read no pause. The signals' silence while paused is DESK-NOTIFY-1B's rule (BATCH 5), not built
 * here: its notice does not exist yet. A source scan — the two are long-lived writers with no seam to call in a unit.
 *
 * Red-proof, against this file alone: `pauseInForceAt` imported into the fill's voice — this case went red.
 */
const PAUSE_READERS = /day_pauses|pauseInForceAt|day-pauses|usePauseNow|usePlanBirth/

describe('a pause never silences', () => {
  it.each(['server/live/fill-voice.ts', 'server/tips/look.ts'])('%s reads no pause', (path) => {
    const source = readFileSync(join(ROOT, path), 'utf8')
    expect(source.length).toBeGreaterThan(200)
    expect(source).not.toMatch(PAUSE_READERS)
  })
})
