import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { REFUSAL_MAX } from './outside-text.ts'
import { readPlanBlock, type BlockRead } from './plan-block.ts'
import { refusalLine } from './plan-block-refusal.ts'

/** «HAMRAH-PLAN» read whole or refused with its line (SCAN-2, D-1264). `PLAN_BLOCK.md`'s two examples are read here too. */
const ONE = ['HAMRAH-PLAN 1', 'symbol: XAUUSD', 'side: LONG', 'entry: 3611.00', 'stop: 3606.60', 'END']
const TWO = ['HAMRAH-PLAN 2', 'symbol: XAUUSD', 'side: SHORT', 'entry: 3611.00', 'stop: 3615.40', 'target: 3606.60', 'target_2: 3602.20', 'lots_1: 0.10', 'lots_2: 0.10', 'END']
const text = (lines: readonly string[]): string => lines.join('\n')
/** The block with lines added before its END. */
const plus = (base: readonly string[], ...more: string[]): string => text([...base.slice(0, -1), ...more, 'END'])
const without = (base: readonly string[], key: string): string[] => base.filter((line) => !line.startsWith(`${key}:`))

function refusal(input: string): unknown {
  const read = readPlanBlock(input)
  return read.read === 'REFUSED' ? { line: read.refusal.line, ...read.refusal.why } : read.read
}
function whole(input: string): Extract<BlockRead, { read: 'WHOLE' }>['block'] {
  const read = readPlanBlock(input)
  if (read.read !== 'WHOLE') throw new Error(JSON.stringify(read))
  return read.block
}

describe('a block', () => {
  it('is found inside a chat’s answer, whatever ends its lines, and the lines around it are never read', () => {
    for (const end of ['\n', '\r\n', '\r']) {
      const block = whole(['Here is the plan — entry: 1', '```', ...ONE, '```', 'side: SHORT'].join(end))
      expect(block).toMatchObject({ version: 1, line: 3, values: { side: { value: 'LONG', line: 5 } }, notes: [] })
    }
    expect(whole(`\uFEFF${text(ONE)}`).version).toBe(1)
  })

  it('is not there: no header alone on its line', () => {
    for (const other of ['', 'hello', 'see HAMRAH-PLAN 2 below', 'HAMRAH-PLANS 2\nEND', 'hamrah-plan 2\nEND', 'x'.repeat(50_000)]) expect(refusal(other)).toBe('NONE')
  })

  it('has one identity however it is spaced, and another when a character of it changes', () => {
    const same = [text(TWO), text(TWO.map((line) => `  ${line.replace(': ', ':\t ')} `)), `before\r\n${TWO.join('\r\n\r\n')}\r\nafter`]
    expect(new Set(same.map((one) => whole(one).sha256)).size).toBe(1)
    expect(whole(text(TWO).replace('3611.00', '3611.01')).sha256).not.toBe(whole(text(TWO)).sha256)
  })

  it('keeps his notes in order, with the half-space, and the reason', () => {
    const block = whole(plus(ONE, 'note: برگشت از کف — نیم\u200cفاصله', 'structural_cancel: 3600.00', 'structural_cancel_reason: زیر کف: دیروز', 'note: second'))
    expect(block.notes).toEqual(['برگشت از کف — نیم\u200cفاصله', 'second'])
    expect(block.values.structural_cancel_reason?.value).toBe('زیر کف: دیروز')
  })
})

describe('a block is refused whole, with its line', () => {
  const at = (line: number | null, why: string, rest: object = {}): object => ({ line, why, ...rest })

  it.each([
    ['a version it does not know', text(['HAMRAH-PLAN 3', 'END']), at(1, 'VERSION', { version: '3' })],
    ['no version', text(['HAMRAH-PLAN', 'END']), at(1, 'VERSION', { version: '—' })],
    ['no END', text(ONE.slice(0, -1)), at(1, 'NO_END')],
    ['a second END', text([...ONE, 'END']), at(7, 'SECOND_END')],
    ['a second block', text([...ONE, ...ONE]), at(7, 'SECOND_BLOCK')],
    ['more than 8 KiB', `${text(ONE)}\n${'م'.repeat(4_200)}`, at(null, 'TOO_LONG')],
    ['an unknown key', plus(TWO, 'risk_pct: 0.5'), at(10, 'UNKNOWN_KEY', { key: 'risk_pct', version: 2 })],
    ['a key of the language', plus(TWO, 'constructor: 1'), at(10, 'UNKNOWN_KEY', { key: 'constructor', version: 2 })],
    ['lots in version 1', plus(ONE, 'lots: 0.10'), at(6, 'UNKNOWN_KEY', { key: 'lots', version: 1 })],
    ['a key given twice', plus(ONE, 'entry: 3611.00'), at(6, 'REPEATED', { key: 'entry' })],
    ['a line that is no pair', plus(ONE, 'good luck'), at(6, 'NOT_A_PAIR', { text: 'good luck' })],
    ['no value', plus(ONE, 'target:'), at(6, 'EMPTY', { key: 'target' })],
    ['a missing key', text(without(ONE, 'stop')), at(1, 'MISSING', { key: 'stop' })],
    ['Persian digits', plus(ONE, 'target: ۳۶۲۰'), at(6, 'CHARACTERS', { key: 'target', text: '۳۶۲۰' })],
    ['a direction mark in a note', plus(ONE, 'note: a\u202Eb'), at(6, 'CHARACTERS', { key: 'note', text: 'a\uFFFDb' })],
    ['a comma in a price', plus(ONE, 'target: 3,620.00'), at(6, 'FORM', { key: 'target', form: '3611.00', text: '3,620.00' })],
    ['a signed price', plus(ONE, 'target: -3620'), at(6, 'FORM', { key: 'target', form: '3611.00', text: '-3620' })],
    ['one decimal of lots', plus(without(ONE.map((l) => l.replace('PLAN 1', 'PLAN 2')), 'x'), 'lots: 0.1'), at(6, 'FORM', { key: 'lots', form: '0.10', text: '0.1' })],
    ['lots of nothing', plus(ONE.map((l) => l.replace('PLAN 1', 'PLAN 2')), 'lots: 0.00'), at(6, 'FORM', { key: 'lots', form: '0.10', text: '0.00' })],
    ['a day that does not exist', plus(ONE, 'expiry_broker: 2026-02-30 11:00:00'), at(6, 'FORM', { key: 'expiry_broker', form: 'YYYY-MM-DD HH:MM:00', text: '2026-02-30 11:00:00' })],
    ['an expiry with seconds', plus(ONE, 'expiry_broker: 2026-12-23 11:00:30'), at(6, 'FORM', { key: 'expiry_broker', form: 'YYYY-MM-DD HH:MM:00', text: '2026-12-23 11:00:30' })],
    ['target_2 without target', text(without(without(without(TWO, 'target'), 'lots_1'), 'lots_2')), at(6, 'WITHOUT', { key: 'target_2', needed: 'target' })],
    ['lots with two targets', plus(without(without(TWO, 'lots_1'), 'lots_2'), 'lots: 0.20'), at(8, 'LOTS_WITH_TWO')],
    ['one half alone', text(without(TWO, 'lots_2')), at(8, 'WITHOUT', { key: 'lots_1', needed: 'lots_2' })],
    ['halves with one target', text(without(TWO, 'target_2')), at(7, 'WITHOUT', { key: 'lots_1', needed: 'target_2' })],
    ['a reason without its level', plus(ONE, 'structural_cancel_reason: x'), at(6, 'WITHOUT', { key: 'structural_cancel_reason', needed: 'structural_cancel' })],
    ['an invalidation without its level', plus(ONE, 'invalidation_kind: TRADES_BEYOND'), at(6, 'WITHOUT', { key: 'invalidation_kind', needed: 'invalidation_level' })],
    ['a play’s version without the play', plus(ONE, 'play_version: 1.0'), at(6, 'WITHOUT', { key: 'play_version', needed: 'play' })],
  ])('%s', (_name, input, expected) => {
    expect(refusal(input)).toEqual(expected)
  })
})

describe('whatever the text holds', () => {
  it('never throws, reads whole or not at all, and its refusal is one short clean line in both languages', () => {
    let seed = 7
    const next = (upTo: number): number => { seed = (seed * 48_271) % 2_147_483_647; return seed % upTo }
    const odd = ['\u0000', '\u001b', '\u202e', '\u2028', '\ud800', '\udc00', '😀', '۱', ':', '\n', '\r', 'END', 'HAMRAH-PLAN 2', '\t', ' ', '__proto__: 1', '9'.repeat(400), 'ژ'.repeat(200), '.', '-']
    const bases = [text(ONE), text(TWO), plus(TWO, 'note: سلام', 'chat_clock: 2026-12-23T11:29:10+03:30', 'login: 12345678')]
    for (let round = 0; round < 6_000; round += 1) {
      let mutated = bases[next(bases.length)] ?? ''
      for (let change = 0; change <= next(3); change += 1) {
        const from = next(mutated.length + 1)
        mutated = mutated.slice(0, from) + (next(3) === 0 ? '' : odd[next(odd.length)] ?? '') + mutated.slice(from + next(6))
      }
      const read = readPlanBlock(mutated)
      if (read.read === 'WHOLE') {
        const { values, notes } = read.block
        for (const [key, given] of Object.entries(values)) expect(mutated, key).toContain(given.value)
        for (const note of notes) expect(mutated).toContain(note)
        expect(values.symbol !== undefined && values.side !== undefined && values.entry !== undefined && values.stop !== undefined).toBe(true)
      }
      if (read.read !== 'REFUSED') continue
      for (const language of ['en', 'fa'] as const) {
        const line = refusalLine(read.refusal, language)
        // `plan_inbox.refusal`'s own rule (0098).
        // eslint-disable-next-line no-control-regex -- the rule IS "no control character"
        expect(line).toMatch(/^[^\u0000-\u001F\p{Cs}]{1,300}$/u)
        expect(Array.from(line).length).toBeLessThan(REFUSAL_MAX)
      }
    }
  })
})

describe('PLAN_BLOCK.md', () => {
  const doc = readFileSync(new URL('./PLAN_BLOCK.md', import.meta.url), 'utf8')
  const examples = [...doc.matchAll(/```\r?\n(HAMRAH-PLAN \d[\s\S]*?\nEND)\r?\n```/g)].map((match) => match[1] ?? '')

  it('has examples this reader reads, one of each version', () => {
    expect(examples.map((one) => whole(one).version)).toEqual([1, 2])
  })

  it('names every key an example or the reader has', () => {
    for (const example of examples) for (const key of Object.keys(whole(example).values)) expect(doc).toContain(`| \`${key}\` |`)
  })
})
