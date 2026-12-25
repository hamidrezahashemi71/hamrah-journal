import type { ReadableStorage, WritableStorage } from '../../../app/language.ts'

/**
 * **The symbol «سطوح» comes back to** (his word of 2026-12-25 19:27; D-1234): the one he last chose there, for this
 * account, on this machine — a preference of this browser, never the server's. It decides where a paste is written, so
 * a symbol the account no longer offers is not used: the tab then opens as it does with none chosen, on the first.
 * Storage that throws reads as none chosen and writes as nothing.
 */
export const symbolChoiceKey = (accountId: string): string => `hamrah.levels.symbol.${accountId}`

export function readSymbolChoice(accountId: string, storage: () => ReadableStorage): string | null {
  try {
    return storage().getItem(symbolChoiceKey(accountId))
  } catch {
    return null
  }
}

export function writeSymbolChoice(accountId: string, symbol: string, storage: () => WritableStorage): void {
  try {
    storage().setItem(symbolChoiceKey(accountId), symbol)
  } catch {
    // A browser that refuses it: the tab still shows the symbol, it just will not be remembered.
  }
}

/** The symbol the tab shows: his choice while the account offers it, else the first — null with none to show. */
export function shownSymbolOf<T extends { readonly symbol: string }>(symbols: readonly T[], chosen: string | null): T | null {
  return symbols.find((one) => one.symbol === chosen) ?? symbols[0] ?? null
}
