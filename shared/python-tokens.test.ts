import { describe, expect, it } from 'vitest'

import { PyTokenError, tokenizePython } from './python-tokens.ts'

const names = (source: string): string[] =>
  tokenizePython(source).filter((token) => token.type === 'name').map((token) => token.text)
const strings = (source: string): string[] =>
  tokenizePython(source).filter((token) => token.type === 'string').map((token) => token.text)

describe('tokenizePython', () => {
  it('reads names, operators and line numbers', () => {
    const tokens = tokenizePython('x = mt5.orders_get()\ny = 1')
    expect(tokens.map((token) => token.text)).toEqual(['x', '=', 'mt5', '.', 'orders_get', '(', ')', 'y', '=', '1'])
    expect(tokens.at(-1)?.line).toBe(2)
  })

  it('drops comments, so an explanation is not code', () => {
    expect(names('# never call order_send\nx = 1  # order_check')).toEqual(['x'])
  })

  it('keeps string content out of the names, whatever the quotes or prefix', () => {
    const source = [
      `a = "order_send"`,
      `b = 'it''s'`,
      `c = """one\norder_send\n"""`,
      `d = rb'\\d'`,
      `e = u"x"`,
      `f = Rb"y"`,
    ].join('\n')
    expect(names(source)).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(strings(source)).toEqual(['order_send', 'it', 's', 'one\norder_send\n', '\\d', 'x', 'y'])
  })

  it('counts the lines a triple-quoted string spans', () => {
    const tokens = tokenizePython('"""a\nb\nc"""\nz')
    expect(tokens.at(-1)).toMatchObject({ type: 'name', text: 'z', line: 4 })
  })

  it('does not end a string at an escaped quote', () => {
    expect(strings(`s = "a\\"order_send"\nt = r'\\''`)).toEqual(['a"order_send', "\\'"])
  })

  it('reads f-string fields as code, including nested strings, conversions and specs', () => {
    const source = `f"call {getattr(mt5, 'x')()!r:>{width}} and {{literal}}"`
    expect(names(source)).toEqual(['getattr', 'mt5', 'width'])
    expect(strings(source)).toEqual(['call ', 'x', ' and {literal}'])
  })

  it('does not take != inside a field for a conversion', () => {
    expect(names(`f"{a != b}"`)).toEqual(['a', 'b'])
  })

  it('reads a t-string like an f-string', () => {
    expect(names(`t"{eval(x)}"`)).toEqual(['eval', 'x'])
  })

  it('normalises names as Python does (NFKC)', () => {
    expect(names('ｏｒｄｅｒ_ｓｅｎｄ()')).toEqual(['order_send'])
  })

  it('does not read a prefix-shaped name as a prefix when no quote follows', () => {
    expect(names('rb = f + br')).toEqual(['rb', 'f', 'br'])
  })

  it('joins a backslash-continued line', () => {
    expect(tokenizePython('x = \\\n  mt5').map((token) => token.text)).toEqual(['x', '=', 'mt5'])
  })

  it('refuses what it cannot read, rather than guessing', () => {
    expect(() => tokenizePython('"open')).toThrow(PyTokenError)
    expect(() => tokenizePython('"open\n"')).toThrow(PyTokenError)
    expect(() => tokenizePython('f"{x"')).toThrow(PyTokenError)
    expect(() => tokenizePython('f"a } b"')).toThrow(PyTokenError)
  })
})
