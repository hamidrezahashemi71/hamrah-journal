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
 */
export function RecordButton({ kind, onRecord }: { kind: CardKindId; onRecord: () => void }) {
  const label = useWords(getCardKindUi(kind).words).label
  const words = useWords(CARDS_WORDS).kinds

  return (
    <Button size="sm" variant="secondary" onClick={onRecord}>
      {words.record(label)}
    </Button>
  )
}
