/**
 * **Python source as tokens** — the reading half of the MetaTrader read-only guard (D-236).
 *
 * The guard has to run in `pnpm verify` on a machine with no Python (`PHASE2_MT5_FILL_SPEC.md` §9), so it
 * cannot ask Python's own `ast` module. This is the next best thing, and it is **weaker than a syntax tree**:
 * it knows what is a comment, a string and a name, and nothing about statements, scopes or what a name is
 * bound to. The rules in `connector-guard.ts` are written against that limit, not around it.
 *
 * What it does get right, because each is a way a forbidden name could hide from a naive scan:
 *
 * - **comments** are dropped, so a comment explaining why `order_send` is banned is not a hit;
 * - **strings** are their own tokens, with every prefix (`r b u f t` and pairs of them), triple quotes and
 *   escapes, so a string is never read as code and code is never read as a string;
 * - **f-string replacement fields are code** — `f"{getattr(mt5, x)()}"` is a call, and is tokenised as one;
 * - **names are NFKC-normalised**, as Python itself does, so a fullwidth `ｏrder_send` *is* `order_send`.
 *
 * Imported by tests alone, like `source-files.ts`.
 */

export type PyTokenType = 'name' | 'string' | 'number' | 'op'

export interface PyToken {
  readonly type: PyTokenType
  /** A name normalised as Python normalises it; a string's text, with f-string fields removed. */
  readonly text: string
  readonly line: number
}

/** Refused rather than guessed: a file the tokenizer cannot read is a file the guard cannot vouch for. */
export class PyTokenError extends Error {}

const STRING_PREFIXES = new Set(['r', 'u', 'b', 'f', 't', 'br', 'rb', 'fr', 'rf', 'tr', 'rt'])
const NAME_START = /[\p{L}\p{Nl}_]/u
const NAME_PART = /[\p{L}\p{Nl}\p{Mn}\p{Mc}\p{Nd}\p{Pc}_]/u
const OPENERS = new Set(['(', '[', '{'])
const CLOSERS = new Set([')', ']', '}'])

export function tokenizePython(source: string): PyToken[] {
  const reader = new Reader(source)
  reader.readCode('file')
  return reader.tokens
}

class Reader {
  readonly tokens: PyToken[] = []
  private i = 0
  private line = 1
  private readonly src: string

  constructor(source: string) {
    this.src = source
  }

  /**
   * Code until the end of the file, or — inside an f-string field — until the `}` or `:` that closes the
   * field at bracket depth zero. Returns the character that stopped it.
   */
  readCode(mode: 'file' | 'field'): string {
    let depth = 0
    while (this.i < this.src.length) {
      const c = this.src.charAt(this.i)
      if (mode === 'field' && depth === 0 && (c === '}' || c === ':' || c === '!')) {
        // `!=` is an operator, not a conversion: only a lone `!` ends the expression.
        if (!(c === '!' && this.src.charAt(this.i + 1) === '=')) return c
      }
      if (c === '\n') { this.line += 1; this.i += 1; continue }
      if (c === '\\' && this.src.charAt(this.i + 1) === '\n') { this.line += 1; this.i += 2; continue }
      if (c === '\\' && this.src.slice(this.i + 1, this.i + 3) === '\r\n') { this.line += 1; this.i += 3; continue }
      if (/\s/.test(c)) { this.i += 1; continue }
      if (c === '#') { while (this.i < this.src.length && this.src.charAt(this.i) !== '\n') this.i += 1; continue }
      if (c === '"' || c === "'") { this.readString(''); continue }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(this.src.charAt(this.i + 1)))) { this.readNumber(); continue }

      const point = String.fromCodePoint(this.src.codePointAt(this.i) ?? 0)
      if (NAME_START.test(point) || NAME_START.test(point.normalize('NFKC'))) { this.readName(); continue }

      if (OPENERS.has(c)) depth += 1
      if (CLOSERS.has(c)) depth -= 1
      this.push('op', c)
      this.i += 1
    }
    if (mode === 'field') throw new PyTokenError(`line ${String(this.line)}: an f-string field is never closed`)
    return ''
  }

  private push(type: PyTokenType, text: string, line: number = this.line): void {
    this.tokens.push({ type, text, line })
  }

  private readName(): void {
    let name = ''
    while (this.i < this.src.length) {
      const point = String.fromCodePoint(this.src.codePointAt(this.i) ?? 0)
      if (!NAME_PART.test(point) && !NAME_PART.test(point.normalize('NFKC'))) break
      name += point
      this.i += point.length
    }
    const quote = this.src.charAt(this.i)
    if ((quote === '"' || quote === "'") && STRING_PREFIXES.has(name.toLowerCase())) {
      this.readString(name.toLowerCase())
      return
    }
    this.push('name', name.normalize('NFKC'))
  }

  private readNumber(): void {
    const start = this.i
    while (this.i < this.src.length && /[0-9A-Za-z_.]/.test(this.src.charAt(this.i))) this.i += 1
    this.push('number', this.src.slice(start, this.i))
  }

  /** A string literal whose opening quote is at `this.i`. */
  private readString(prefix: string): void {
    const quote = this.src.charAt(this.i)
    const triple = this.src.slice(this.i, this.i + 3) === quote.repeat(3)
    const closing = triple ? quote.repeat(3) : quote
    const raw = prefix.includes('r')
    const formatted = prefix.includes('f') || prefix.includes('t')
    const startLine = this.line
    this.i += closing.length

    let text = ''
    const flush = (): void => {
      this.push('string', text, startLine)
      text = ''
    }

    for (;;) {
      if (this.i >= this.src.length) throw new PyTokenError(`line ${String(startLine)}: a string is never closed`)
      if (this.src.startsWith(closing, this.i)) { this.i += closing.length; break }

      const c = this.src.charAt(this.i)
      if (c === '\n') {
        if (!triple) throw new PyTokenError(`line ${String(startLine)}: a string is never closed`)
        this.line += 1
      }
      if (c === '\\') {
        const next = this.src.charAt(this.i + 1)
        if (next === '\n') this.line += 1
        text += raw ? c + next : next
        this.i += 2
        continue
      }
      if (formatted && (c === '{' || c === '}')) {
        if (this.src.charAt(this.i + 1) === c) { text += c; this.i += 2; continue }
        if (c === '}') throw new PyTokenError(`line ${String(this.line)}: a lone } in an f-string`)
        flush()
        this.i += 1
        this.readField()
        continue
      }
      text += c
      this.i += 1
    }
    flush()
  }

  /** One `{…}` replacement field: an expression, then an optional `!r`, then an optional format spec. */
  private readField(): void {
    let stop = this.readCode('field')
    if (stop === '!') {
      this.i += 1
      while (/[A-Za-z]/.test(this.src.charAt(this.i))) this.i += 1
      stop = this.src.charAt(this.i)
    }
    if (stop === ':') {
      this.i += 1
      this.readSpec()
      return
    }
    if (stop !== '}') throw new PyTokenError(`line ${String(this.line)}: an f-string field is never closed`)
    this.i += 1
  }

  /** A format spec is text again, and may hold fields of its own (`{x:{width}}`). */
  private readSpec(): void {
    for (;;) {
      const c = this.src.charAt(this.i)
      if (this.i >= this.src.length) throw new PyTokenError(`line ${String(this.line)}: a format spec is never closed`)
      if (c === '}') { this.i += 1; return }
      if (c === '{') { this.i += 1; this.readField(); continue }
      this.i += 1
    }
  }
}
