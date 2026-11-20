import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { getCardKindUi } from './kinds/index.ts'
import { CARDS_WORDS } from './locale/index.ts'

/**
 * **"Record the trade"** — the one press between a plan and the trade it became (Part 2 §9).
 *
 * Its own component because it appears in two places — beside Edit on the plan's card, and on the
 * plan's row in the open-plans strip — and the two must never disagree about what it is called.
 * The noun is the label of the kind being recorded, in the page's language, read from that kind's own
 * words — never a word written here (D-163).
 *
 * `secondary` rather than the row's `ghost`: on an open plan this is the next thing that happens, and
 * it should read as an action rather than as housekeeping beside Edit and Delete.
 *
 * **Its place is explicit** (rule 12; UX-11 item 7, D-1035): `primary`, the card's primary in its header — where it
 * stays while the account's switch is off — or `offer`, a ghost in the plan's body beside the closure control, the
 * lesser place the send had, once the send takes the primary (recording is automatic by default).
 */
export type RecordPlace = 'primary' | 'offer'

export function RecordButton({ kind, onRecord, place }: { kind: CardKindId; onRecord: () => void; place: RecordPlace }) {
  const label = useWords(getCardKindUi(kind).words).label
  const words = useWords(CARDS_WORDS).kinds

  return (
    <Button size="sm" variant={place === 'primary' ? 'secondary' : 'ghost'} data-record-place={place} onClick={onRecord}>
      {words.record(label)}
    </Button>
  )
}
