import { VALUE_LABELS } from '../../../shared/card-revisions/labels.ts'
import { ENTRY_TYPES, type EntryType } from '../../../shared/schemas/entry-type.ts'
import { useLanguage, useWords } from '../../app/locale/useWords.ts'
import { ChipGroup } from '../../design/index.ts'
import { ENTRY_TYPE_WORDS } from './locale/index.ts'
import styles from './EntryTypeChips.module.css'

/** A chip's words: the card history's own (`VALUE_LABELS.entry_type`), so a chip and its history line say one thing. */
export function entryTypeLabel(value: EntryType, language: 'fa' | 'en'): string {
  return VALUE_LABELS.entry_type?.[value]?.[language] ?? value
}

/**
 * **How he means to get in** (GREEN-3 A, JOURNAL_REVIEW §5 G4) — eight chips, one or none, in the plan form and in the
 * sizing panel. The setup stays the context; this is the mechanism (owner's ruling 2026-10-21). Optional: a plan that
 * says none is every plan written before 0043.
 */
export function EntryTypeChips({ value, onChange, disabled = false }: {
  readonly value: EntryType | null
  readonly onChange: (next: EntryType | null) => void
  readonly disabled?: boolean
}) {
  const words = useWords(ENTRY_TYPE_WORDS)
  const language = useLanguage()
  return (
    <div className={styles.row}>
      <span className={styles.label}>{words.label}</span>
      <ChipGroup name="entry-type" label={words.label} value={value} onChange={onChange} disabled={disabled}
        chips={ENTRY_TYPES.map((type) => ({ value: type, label: entryTypeLabel(type, language) }))} />
    </div>
  )
}
