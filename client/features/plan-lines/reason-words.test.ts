import { describe, expect, it } from 'vitest'

import { wordsFor } from '../../app/locale/useWords.ts'
import { CHART_LEVEL_LABEL_MAX } from '../../../shared/schemas/chart-level.ts'
import { PLAN_LINES_WORDS } from './locale/index.ts'

/**
 * **Why a line of his paste was not read — the words as he approved them** (CHART-1; `FARSI_COPY_REVIEW.md` §157 row 37,
 * APPROVED 2026-12-03, as proposed). The parser says `longLabel` with the table's ceiling (`parse.ts`, `max`); the panel
 * (session 3) puts these words under the line. Red-proof, against this file alone: a word changed in the Farsi — red.
 */
describe('§157 row 37 — a meaning longer than the table keeps', () => {
  it('says the ceiling, in both languages, as approved', () => {
    const max = String(CHART_LEVEL_LABEL_MAX)
    expect(wordsFor(PLAN_LINES_WORDS, 'en').reason.longLabel(max)).toBe('the meaning is longer than 120 characters')
    expect(wordsFor(PLAN_LINES_WORDS, 'fa').reason.longLabel(max)).toBe('معنا بیش از 120 نویسه است')
  })
})
