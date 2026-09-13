import { Button } from '../../design/index.ts'

/**
 * **"Record the trade"** — the one press between a plan and the trade it became (Part 2 §9).
 *
 * Its own component because it appears in two places — beside Edit on the plan's card, and on the
 * plan's row in the open-plans strip — and the two must never disagree about what it is called.
 * The noun is the registry's label for the kind being recorded, not a word written here.
 *
 * `secondary` rather than the row's `ghost`: on an open plan this is the next thing that happens, and
 * it should read as an action rather than as housekeeping beside Edit and Delete.
 */
export function RecordButton({ label, onRecord }: { label: string; onRecord: () => void }) {
  return (
    <Button size="sm" variant="secondary" onClick={onRecord}>
      Record the {label.toLowerCase()}
    </Button>
  )
}
