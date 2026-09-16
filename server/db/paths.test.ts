import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { DEFAULT_DATA_ROOT, resolveDataRoot } from './paths.ts'

/**
 * **His journal stays where it is** (13c). The data root became a stated setting; these hold the default
 * to exactly what it was, and the blank value to "unset".
 *
 * The repository root is worked out here from this file's own location, not taken from `paths.ts`, so a
 * change to the default has to be made in two places on purpose.
 */
const REPO_DATA = path.join(fileURLToPath(new URL('../..', import.meta.url)), 'data')

describe('the data root', () => {
  it('is <repo>/data when nothing is set — the folder his journal has always been in', () => {
    expect(DEFAULT_DATA_ROOT).toBe(REPO_DATA)
    expect(resolveDataRoot({})).toBe(REPO_DATA)
  })

  it.each(['', '   '])('treats a blank variable (%j) as unset, never as the working directory', (blank) => {
    expect(resolveDataRoot({ HAMRAH_DATA_ROOT: blank })).toBe(REPO_DATA)
  })

  it('takes a set value, as an absolute path', () => {
    const elsewhere = path.resolve('some', 'other', 'journal')
    expect(resolveDataRoot({ HAMRAH_DATA_ROOT: elsewhere })).toBe(elsewhere)
    expect(path.isAbsolute(resolveDataRoot({ HAMRAH_DATA_ROOT: 'relative-journal' }))).toBe(true)
  })

  it('uses the fallback it is given, so a caller with its own default reads the variable the same way', () => {
    expect(resolveDataRoot({}, '/fallback')).toBe('/fallback')
    expect(resolveDataRoot({ HAMRAH_DATA_ROOT: '' }, '/fallback')).toBe('/fallback')
  })
})
