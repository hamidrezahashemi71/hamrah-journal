import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { BEGIN, blockOf, END, fixtures, identifierOf, INCLUDE, withBlock } from './chart-fixtures.ts'

/**
 * **The indicator's self-test parses the SAME bytes the journal's writers are pinned to** (CHART-1, D-1130; scope-warden's
 * cut, CHART-1B). `indicator/tests/fixtures/` is the one truth (the levels, plans and settings files the writers' tests
 * hold, and the status file 1.03 must write); `PrepFixtures.mqh`'s generated block holds them as `uchar` arrays. A fixture
 * changed and not regenerated, or the block edited by hand, fails here. No test here can run MQL5 (D-314). Red-proofs,
 * against this file alone: one byte of the block changed — red; a fixture's array left out — red; a fixture changed and
 * the block not regenerated — red.
 */
const include = (): string => fs.readFileSync(INCLUDE, 'utf8').replace(/\r\n/g, '\n')

/** The block read back as MQL5 would: each array's numbers, by its name. */
function arraysOf(text: string): Map<string, number[]> {
  const arrays = new Map<string, number[]>()
  for (const match of text.matchAll(/uchar (FX_[A-Z0-9_]+)\[\] =\n {2}\{\n([\s\S]*?)\n {2}\};/g)) {
    arrays.set(match[1] ?? '', (match[2] ?? '').split(/[\s,]+/).filter((part) => part !== '').map(Number))
  }
  return arrays
}

describe('the self-test’s byte fixtures', () => {
  it('PrepFixtures.mqh holds the block the generator makes from the fixtures folder, exactly', () => {
    const text = include()
    expect(text.indexOf(BEGIN)).toBeGreaterThan(-1)
    expect(text.slice(text.indexOf(BEGIN), text.indexOf(END) + END.length)).toBe(blockOf(fixtures()))
  })

  it('every fixture reads back from it byte for byte, under its own name — six of them', () => {
    const arrays = arraysOf(include())
    const files = fixtures()
    expect(files.map((file) => file.name).filter((name) => /^(levels|plans|settings|status)_/.test(name))).toHaveLength(6)
    expect([...arrays.keys()].sort()).toEqual(files.map((file) => identifierOf(file.name)).sort())
    for (const file of files) {
      expect(arrays.get(identifierOf(file.name))).toEqual([...file.bytes])
      expect(include()).toContain(`const string ${identifierOf(file.name)}_NAME = "${file.name}";`)
    }
  })

  it('puts the block in once and replaces only it', () => {
    const block = blockOf([{ name: 'a_1.csv', bytes: new Uint8Array([35, 13, 10]) }])
    const once = withBlock('// head\n', block)
    expect(once).toBe(`// head\n\n${block}\n`)
    expect(withBlock(once, blockOf([]))).toBe(`// head\n\n${blockOf([])}\n`)
  })
})
