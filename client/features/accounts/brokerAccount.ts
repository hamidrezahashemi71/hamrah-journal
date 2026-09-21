/**
 * **The broker account number a person types, read as a number or refused** (day 18, D-244).
 *
 * Pure, and its own file so it can be unit-tested without a form. An MT5 login is digits and nothing
 * else — no separators, no decimal point, no sign — so this is deliberately stricter than "something
 * `Number` can parse": `5308 0421`, `53,080,421` and `5.3e7` are all things a person could type and
 * none of them is an account number.
 *
 * **Empty is not zero** (`shared/no-absence-as-zero.test.ts`'s subject): an empty box means *not bound*,
 * which is `null`, and it is the state every account starts in. It is never `0`, which the DDL refuses.
 */
export type BrokerAccountText =
  | { ok: true; value: number | null }
  | { ok: false }

export function parseBrokerAccount(text: string): BrokerAccountText {
  const trimmed = text.trim()
  if (trimmed === '') return { ok: true, value: null }

  // Digits only, and not all zeroes. `Number` on a digit string is exact well past any real login.
  if (!/^[0-9]+$/.test(trimmed)) return { ok: false }

  const value = Number(trimmed)
  if (!Number.isSafeInteger(value) || value <= 0) return { ok: false }

  return { ok: true, value }
}
