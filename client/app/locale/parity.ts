/**
 * **Whether two locales say the same things** — the key-parity rule of spec §8, as a pure function (D-152).
 *
 * > Both locales have exactly the same key set. A missing translation must fail the build, not fall back
 * > to a key name on screen.
 *
 * `Words<T>` already makes a mismatch a type error. This is the same rule at run time, for two reasons: vitest
 * does not type-check, and a few failures are invisible to a type — an empty string, and an English sentence
 * pasted into the Farsi file, which type-checks perfectly and is exactly the fallback the rule forbids.
 *
 * Returns every disagreement as a sentence naming its key path; empty when the two agree. Pure, so the rule
 * is proven on fixture objects before any real locale exists (`parity.test.ts`).
 */

/**
 * Strings that are the same in both languages **on purpose** — each one a Latin token he reads that way in
 * MetaTrader and TradingView. Every entry weakens the "pasted English" check, so the list stays short.
 */
export const SAME_IN_BOTH: ReadonlySet<string> = new Set(['R:R', 'HH:MM', 'AI', 'E', 'SL', 'TP', 'TP2']) // `AI`: the owner's ruling, 2026-10-12 (§50); a plan's marks: 2026-11-23 15:16 (§153)

/**
 * One word or sentence. The discriminant is `shape`, not `kind`: `kind === …` is the card-kind lint rule's
 * selector, and a guard comparing its own field would trip it — the collision ARCHITECTURE.md §7 records.
 */
type Leaf = { readonly shape: 'string'; readonly value: string } | { readonly shape: 'function'; readonly arity: number }

/** Every leaf under an object, keyed by its dotted path. Anything that is not a word is reported. */
function leaves(value: unknown, path: string, into: Map<string, Leaf>, problems: string[], side: string): void {
  if (typeof value === 'string') {
    into.set(path, { shape: 'string', value })
    return
  }
  if (typeof value === 'function') {
    into.set(path, { shape: 'function', arity: value.length })
    return
  }
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) leaves(child, path === '' ? key : `${path}.${key}`, into, problems, side)
    return
  }
  problems.push(`${side} "${path}" is ${Array.isArray(value) ? 'an array' : typeof value}, not a word, a sentence or a group of them`)
}

export function compareLocales(en: unknown, fa: unknown): string[] {
  const problems: string[] = []
  const english = new Map<string, Leaf>()
  const farsi = new Map<string, Leaf>()
  leaves(en, '', english, problems, 'en')
  leaves(fa, '', farsi, problems, 'fa')

  for (const [path, word] of english) {
    const other = farsi.get(path)
    if (other === undefined) {
      problems.push(`"${path}" has no Farsi`)
      continue
    }
    if (word.shape !== other.shape) {
      problems.push(`"${path}" is a ${word.shape} in English and a ${other.shape} in Farsi`)
      continue
    }
    if (word.shape === 'function' && other.shape === 'function' && word.arity !== other.arity) {
      problems.push(`"${path}" takes ${String(word.arity)} figure(s) in English and ${String(other.arity)} in Farsi`)
    }
    if (word.shape === 'string' && other.shape === 'string') {
      if (word.value.trim() === '') problems.push(`"${path}" is empty in English`)
      if (other.value.trim() === '') problems.push(`"${path}" is empty in Farsi`)
      if (other.value !== '' && other.value === word.value && !SAME_IN_BOTH.has(other.value)) {
        problems.push(`"${path}" is the English text in the Farsi file: ${JSON.stringify(other.value)}`)
      }
    }
  }

  for (const path of farsi.keys()) {
    if (!english.has(path)) problems.push(`"${path}" is in Farsi and not in English`)
  }

  return problems
}
