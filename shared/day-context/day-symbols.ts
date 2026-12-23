/**
 * **The symbols a broker day has** (DAY-SYMBOLS-1, D-1218). Pure, so the route, the header and every test read one rule.
 *
 * A day's symbols are those the account **defines** and the day **names**: its 09:30 proposal, a prep run, a call already
 * made, or a live TRADE, PLAN or ANALYSIS card of its tab. The order:
 * 1. the day's own symbol first: the proposal's, else the 2026-10-28 rule's (`daySymbolFor`), when the day names it;
 * 2. then the others, alphabetically.
 *
 * A day that names none still has one symbol, the first of these that gives one:
 * 1. the 2026-10-28 rule's;
 * 2. the account's first definition (`created_at`, then `rowid`). The rule gives none for an account with two definitions
 *    and no live TRADE or PLAN, which is every fresh account.
 *
 * An account that defines nothing has none, and takes no call. A symbol it does not define never becomes a row, even
 * when the day names it. The set only grows through the day: a call keeps its symbol named.
 */
export interface DaySymbolFacts {
  /** The day's 09:30 proposal's symbol; null when the day has none. */
  readonly proposal: string | null
  /** Every other name the day gives: its prep runs', its calls' (null for a call from before 0095), its live cards'. */
  readonly named: readonly (string | null)[]
  /** The 2026-10-28 rule's symbol (`daySymbolFor`); null when it says none. */
  readonly latest: string | null
  /** The account's definitions, in the order they were written. */
  readonly defined: readonly string[]
}

export function daySymbols(facts: DaySymbolFacts): string[] {
  const defined = new Set(facts.defined)
  const isDefined = (symbol: string | null): symbol is string => symbol !== null && defined.has(symbol)
  const named = [...new Set([facts.proposal, ...facts.named].filter(isDefined))]
  if (named.length === 0) {
    const one = [facts.latest, facts.defined[0] ?? null].find(isDefined)
    return one === undefined ? [] : [one]
  }
  const own = [facts.proposal, facts.latest].find((symbol) => isDefined(symbol) && named.includes(symbol))
  const others = named.filter((symbol) => symbol !== own).sort(byCodeUnit)
  return own === undefined || own === null ? others : [own, ...others]
}

/** Alphabetical by code unit: symbols are Latin, and the order must not move with the browser's locale. */
function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}
