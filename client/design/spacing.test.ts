import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { filesUnder, ROOT } from '../../shared/source-files.ts'
import { withoutComments } from './token-sheet.ts'

/**
 * **A 2 px gap or padding is `--space-hairline`** (UI_DESIGN_SYSTEM.md §8 Q6–Q7, DS-2, D-825). Twenty sites wrote it as a
 * literal; one name keeps the one step under the 4 px scale findable, and this keeps the next one from slipping back.
 * Space only — a border, an outline, an underline offset or an inset rule is a thickness, not a gap.
 */
const SPACE = /(?:^|[;{\s])((?:gap|row-gap|column-gap|padding|margin)(?:-[a-z-]+)?\s*:[^;{}]*?(?<![\w.-])2px\b[^;{}]*)/g

describe('the hairline step has a name', () => {
  const sheets = filesUnder('client', ['.module.css'])

  it('no component stylesheet writes a 2 px gap, padding or margin as a literal', () => {
    expect(sheets.length).toBeGreaterThan(10)
    const found = sheets.flatMap((path) => [...withoutComments(readFileSync(join(ROOT, path), 'utf8')).matchAll(SPACE)].map((hit) => `${path}: ${(hit[1] ?? '').trim()}`))
    expect(found, 'write var(--space-hairline)').toEqual([])
  })
})
