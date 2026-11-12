import { z } from 'zod'

/**
 * **A card's reference id — `N-7K3QM`: short, stable, typable** (NOTE-1B, D-975; the owner's NOTE-1 item 2).
 *
 * His words: "refer to it in an AI that knows the project — here, for instance — by that id". The kind's letter
 * (`refLetter`, the registry's), a hyphen, and five Crockford base-32 digits of the card's uuid. **Stored** once, when
 * the card is written, and never changed (owner's ruling): a later card that would have the same five digits takes six,
 * the next digit of its own uuid — so `N-7K3QM` stays the card that had it first, whatever happens after.
 *
 * - **The uuid's low digits, not its first bytes.** The uuid is read as one 128-bit number and written least significant
 *   digit first, so a longer ref extends the shorter (`N-7K3QM` → `N-7K3QMX`). In a real (v4) uuid every low bit is
 *   random; a test fixture's ids share their first bytes and differ in their last (`testId`), so the first bytes would
 *   have given every test card the same ref.
 * - **Crockford's alphabet** — no I, L, O or U, nothing he can misread or mistype for another. Typed in either case.
 * - Two distinct uuids part within 26 digits (128 bits), so a ref can always be found; in practice it is 5, and 6 on a
 *   clash (≈ 6 % of journals ever see one by 2,000 cards of a kind).
 */
export const REF_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
export const REF_SHORTEST = 5
export const REF_LONGEST = 26

/** What a stored ref looks like — and what 0067's CHECK accepts: any capital (no kind named in SQL), 5–26 digits. */
export const CardRefSchema = z.string().regex(/^[A-Z]-[0-9A-HJKMNP-TV-Z]{5,26}$/, 'a reference id is a capital, a hyphen and 5 to 26 Crockford digits')
export type CardRef = z.infer<typeof CardRefSchema>

/** The uuid's 26 base-32 digits, least significant first. */
export function refDigitsOf(uuid: string): string {
  let value = BigInt(`0x${uuid.replaceAll('-', '')}`)
  let digits = ''
  for (let at = 0; at < REF_LONGEST; at += 1) {
    digits += REF_ALPHABET[Number(value & 31n)]
    value >>= 5n
  }
  return digits
}

/** The ref at a given length: `refOf('N', id)` → `N-7K3QM`. */
export function refOf(letter: string, uuid: string, length: number = REF_SHORTEST): string {
  return `${letter}-${refDigitsOf(uuid).slice(0, length)}`
}

/** The shortest ref from five digits up that no card holds yet. */
export function firstFreeRef(letter: string, uuid: string, taken: (ref: string) => boolean): string {
  for (let length = REF_SHORTEST; length <= REF_LONGEST; length += 1) {
    const ref = refOf(letter, uuid, length)
    if (!taken(ref)) return ref
  }
  throw new Error(`${uuid}: every reference id from ${refOf(letter, uuid)} to its full length is taken — two cards with one uuid`)
}

export interface RefCandidate {
  readonly id: string
  readonly created_at: string
  readonly letter: string
}

/**
 * **Refs for cards that have none, in the one order everything that assigns them uses** (D-975) — 0067's backfill and the
 * restore of a backup written before it: earliest written first, by instant (offsets differ, so never the text), then id.
 * The same cards therefore get the same refs either way; `taken` holds the refs already in the journal.
 */
export function assignRefs(cards: readonly RefCandidate[], taken: ReadonlySet<string>): Map<string, string> {
  const held = new Set(taken)
  const assigned = new Map<string, string>()
  const order = [...cards].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  for (const card of order) {
    const ref = firstFreeRef(card.letter, card.id, (candidate) => held.has(candidate))
    held.add(ref)
    assigned.set(card.id, ref)
  }
  return assigned
}

/**
 * **Every `#X-…` in a message that could be a ref, uppercased, once each, in order** — `#` + one Latin letter + `-` + three
 * or more Latin letters or digits. Wider than a stored ref on purpose: a ref typed one digit short, or with an O for a 0,
 * is still found, and then matches no card — said plainly, never guessed (owner's ruling: the send is held).
 *
 * **Only where a ref can start** (data-integrity-reviewer m1): not inside a word or a link — `…/page#a-section`,
 * `x#T-shirt` hold nothing. Its limits, said in D-975: a ref typed without its hyphen (`#N7K3QM`) or with two letters is
 * not taken for one — widening the shape would hold every message naming `#note` — and what follows a ref's digits
 * (`#N-7K3QM-2`) is not part of it.
 */
export function refsIn(text: string): string[] {
  const found = [...text.matchAll(/(?<![0-9A-Za-z_#/&=?.-])#([A-Za-z]-[0-9A-Za-z]{3,})/g)].map((match) => (match[1] ?? '').toUpperCase())
  return [...new Set(found)]
}
