import { VALUE_LABELS } from '../../../shared/card-revisions/labels.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { EXIT_WHYS, ExitWhySchema, type ExitWhy } from '../../../shared/schemas/exit-why.ts'
import { useLanguage, useWords } from '../../app/locale/useWords.ts'
import { ChipGroup } from '../../design/index.ts'
import entryStyles from '../entry-type/EntryTypeChips.module.css'
import styles from '../cards/kinds/shared.module.css'
import { EXIT_WHY_WORDS } from './locale/index.ts'

const labelOf = (value: ExitWhy, language: 'fa' | 'en'): string => VALUE_LABELS.exit_why?.[value]?.[language] ?? value

/**
 * **What the form opens with**: his reason when he gave one; else MetaTrader's STOP or TARGET, which are his words too —
 * shown, and saved only when he saves; else none. MetaTrader's OTHER is never pre-chosen: it is the word G6 is about.
 */
export function openingExitWhy(card: Pick<Card, 'exit_why' | 'exit_reason'> | undefined): string {
  if (card === undefined) return ''
  if (card.exit_why !== null) return card.exit_why
  return card.exit_reason === 'STOP' || card.exit_reason === 'TARGET' ? card.exit_reason : ''
}

/** The column as the card stores it: a chip, or null — a word not of the nine is never guessed. */
export function exitWhyColumn(state: string): ExitWhy | null {
  return ExitWhySchema.safeParse(state).data ?? null
}

/**
 * **Why he closed it** (GREEN-3 C, JOURNAL_REVIEW §5 G6) — nine chips in the result form. His reason sits beside
 * MetaTrader's, never over it (D-682): «طبق قانون» or «ترس» is what the broker cannot know.
 */
export function ExitWhyChips({ value, onChange }: { readonly value: string; readonly onChange: (next: string) => void }) {
  const words = useWords(EXIT_WHY_WORDS)
  const language = useLanguage()
  return (
    <div className={entryStyles.row}>
      <span className={entryStyles.label}>{words.label}</span>
      <ChipGroup name="exit-why" label={words.label} value={exitWhyColumn(value)} onChange={(next) => { onChange(next ?? '') }}
        chips={EXIT_WHYS.map((reason) => ({ value: reason, label: labelOf(reason, language) }))} />
    </div>
  )
}

/** His reason on the result, as a line — nothing when he gave none (MetaTrader's own is on the exit line). */
export function ExitWhyLine({ card }: { card: Pick<Card, 'exit_why'> }) {
  const words = useWords(EXIT_WHY_WORDS)
  const language = useLanguage()
  if (card.exit_why === null) return null
  return <p className={styles.fact} data-exit-why={card.exit_why}>{words.label}: {labelOf(card.exit_why, language)}</p>
}
