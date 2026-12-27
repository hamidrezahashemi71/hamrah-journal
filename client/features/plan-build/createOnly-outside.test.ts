import { describe, expect, it } from 'vitest'

import type { CardOutsideInput } from '../../../shared/schemas/card-outside.ts'
import { createOnlyOf } from './usePlanBuildForm.ts'

/**
 * **What a new plan sends once, with its create, being no column** (SCAN-2, D-1262): a block's marker, or a shadow signal —
 * and nothing at all for an ordinary plan, so its create is the request it always was.
 *
 * Red-proof, this file alone: the marker left out.
 */
const OUTSIDE: CardOutsideInput = { source: 'PLAN_BLOCK', format_version: 2, block_sha256: 'a1'.repeat(32), seen_at: '2026-12-27T08:30:00.000Z' }

describe('what the create alone carries', () => {
  it('is each key only when the seed has it', () => {
    expect(createOnlyOf(undefined)).toStrictEqual({})
    expect(createOnlyOf({ body: 'x' })).toStrictEqual({})
    expect(createOnlyOf({ signal_id: 's' })).toStrictEqual({ signal_id: 's' })
    expect(createOnlyOf({ outside: OUTSIDE })).toStrictEqual({ outside: OUTSIDE })
  })
})
