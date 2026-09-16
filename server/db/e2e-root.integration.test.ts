import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { assertPlainDirectory, E2E_DATA_ROOT, e2eRootFrom, ResetRefused } from './e2e-root.ts'
import { DEFAULT_DATA_ROOT } from './paths.ts'

/**
 * The only folder the e2e reset may delete (13c). A mistake here deletes his journal, so each way the
 * variable could point elsewhere is asserted to be refused — the real journal first.
 */
const REPO = fileURLToPath(new URL('../..', import.meta.url))

describe('which folder the reset may delete', () => {
  it('is <repo>/data-e2e and nothing else', () => {
    expect(E2E_DATA_ROOT).toBe(path.join(REPO, 'data-e2e'))
    // The comparison below is string equality against a value `resolveDataRoot` has normalised, so the
    // expected side must already be normal — or a correct variable would be refused (data-integrity-reviewer).
    expect(path.resolve(E2E_DATA_ROOT)).toBe(E2E_DATA_ROOT)
    expect(e2eRootFrom({ HAMRAH_DATA_ROOT: E2E_DATA_ROOT })).toBe(E2E_DATA_ROOT)
  })

  it.each([
    ['the real journal', DEFAULT_DATA_ROOT],
    ['the repository itself', REPO],
    ['a folder inside the test journal', path.join(REPO, 'data-e2e', 'media')],
    ['a sibling with a similar name', path.join(REPO, 'data-e2e-old')],
    ['a climb back to the real journal', path.join(REPO, 'data-e2e', '..', 'data')],
  ])('refuses %s', (_label, root) => {
    expect(() => e2eRootFrom({ HAMRAH_DATA_ROOT: root })).toThrow(ResetRefused)
  })

  it.each([
    ['unset', {}],
    ['blank', { HAMRAH_DATA_ROOT: '' }],
    ['spaces', { HAMRAH_DATA_ROOT: '   ' }],
  ])('refuses a variable that is %s — it never falls back to data/', (_label, env) => {
    expect(() => e2eRootFrom(env)).toThrow(/not set/)
  })

  it('accepts the same folder written with a trailing separator or a redundant step', () => {
    expect(e2eRootFrom({ HAMRAH_DATA_ROOT: `${E2E_DATA_ROOT}${path.sep}` })).toBe(E2E_DATA_ROOT)
    expect(e2eRootFrom({ HAMRAH_DATA_ROOT: path.join(REPO, 'server', '..', 'data-e2e') })).toBe(E2E_DATA_ROOT)
  })
})

describe('what is on disk at that name', () => {
  let scratch: string
  let expected: string

  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-reset-'))
    expected = path.join(scratch, 'data-e2e')
  })

  afterEach(() => {
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  it('passes a plain directory, and a folder that does not exist yet', () => {
    expect(() => { assertPlainDirectory(expected, expected) }).not.toThrow()
    fs.mkdirSync(expected)
    expect(() => { assertPlainDirectory(expected, expected) }).not.toThrow()
  })

  it('refuses a link at that name, which would make the right name delete the wrong folder', () => {
    const journal = path.join(scratch, 'data')
    fs.mkdirSync(journal)
    fs.writeFileSync(path.join(journal, 'hamrah.db'), 'his journal')
    // A junction needs no elevation on Windows; elsewhere it is an ordinary directory symlink.
    fs.symlinkSync(journal, expected, 'junction')

    expect(() => { assertPlainDirectory(expected, expected) }).toThrow(ResetRefused)
    expect(fs.readFileSync(path.join(journal, 'hamrah.db'), 'utf8')).toBe('his journal')
  })
})
