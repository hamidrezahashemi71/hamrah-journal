import { refsIn } from '../../shared/card-ref/ref.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { localDay } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { cardSection } from '../domain/day-export/markdown.ts'
import { readDayExport } from '../http/day-export.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import { getCardByRef } from '../repository/card-ref.ts'

/**
 * **`#N-7K3QM` in his message, resolved to the cards it names** (NOTE-1B, D-975) — his words: "refer to it in an AI that
 * knows the project by that id".
 *
 * - **Only this message** (scope-warden): an earlier one's cards were sent with it, and its answer is in the thread.
 * - **Anything shaped like a ref that names no live card of this account — unknown, in the bin, or another account's —
 *   holds the send** (the owner's plan-mode ruling): `unknown` is returned before anything is stored or spent, and
 *   «گفت‌وگو» says which, plainly. Never the nearest match.
 * - **Each card as day.md writes it** (`cardSection`, from its own day's export — its facts, its own account's currency),
 *   in one block of its own beside the pack; a card the pack already carries is not repeated. A card of another day enters
 *   because he named it — the pack's "today only" rule is about what is sent unasked.
 */
export type RefResolution = { readonly unknown: readonly string[] } | { readonly block: string | null }

export function resolveRefs(deps: { readonly db: Db; readonly calendar?: CalendarSource | undefined }, account: Account, text: string, at: Date, pack: string): RefResolution {
  const refs = refsIn(text)
  if (refs.length === 0) return { block: null }
  const found = refs.map((ref) => ({ ref, card: getCardByRef(deps.db, account.id, ref) }))
  const unknown = found.flatMap((one) => (one.card === null ? [one.ref] : []))
  if (unknown.length > 0) return { unknown }
  const sections = found.flatMap(({ ref, card }) => {
    if (card === null || new RegExp(`^(> )*### \\d\\d:\\d\\d #\\w+ ${ref}( |$)`, 'm').test(pack)) return []
    const read = readDayExport({ db: deps.db, calendar: deps.calendar, today: () => localDay(at) }, account, card.day)
    // No image lines: they name a package's files, and the pack sends none unasked (AI-1A).
    return read === null ? [] : [`## ${ref} — ${card.day}`, '', ...cardSection(card, { ...read.markdown, images: {} })]
  })
  if (sections.length === 0) return { block: null }
  return { block: ['# Cards he referenced in this message (#ref), each as day.md writes it', '', ...sections].join('\n').trimEnd() }
}
