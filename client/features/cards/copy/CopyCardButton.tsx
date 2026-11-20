import type { Card } from '../../../../shared/schemas/card.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Icon } from '../../../design/icons/index.ts'
import { Button } from '../../../design/index.ts'
import { firstLineOf } from '../fold/CardSummary.tsx'
import { useKindName } from '../kinds/index.ts'
import { useCardClipboard } from './cardClipboard.ts'
import { COPY_WORDS } from './locale/index.ts'
import styles from './Copy.module.css'

/**
 * **Copy this card** (UX-4) — a small icon among the card's actions, so it is hidden until the row is pointed at or
 * holds keyboard focus, exactly as Edit and Delete are (`CardShell.module.css`).
 *
 * A real `<button>`, so a press never opens the card (`cardClick.ts`). It puts the card on the in-app clipboard and
 * turns into a tick while that card is the one waiting — the only sign needed, and it moves nothing on the row.
 * Which kinds get one is the list's question to the registry (`isCopyable`); this component is never told a kind.
 */
export function CopyCardButton({ card }: { card: Card }) {
  const words = useWords(COPY_WORDS)
  const clipboard = useCardClipboard()
  const nameOf = useKindName()
  const waiting = clipboard.copied?.cardId === card.id
  const name = waiting ? words.copied : words.copy

  return (
    <Button
      size="sm"
      variant="ghost"
      data-card-copy
      data-state={waiting ? 'copied' : 'idle'}
      aria-label={name}
      title={name}
      onClick={() => { clipboard.copy({ cardId: card.id, firstLine: firstLineOf(card.body) ?? nameOf(card.kind) }) }}
    >
      <CopyIcon done={waiting} />
    </Button>
  )
}

/** Two sheets, or a tick — `CopyFigure`'s drawing, in the text's colour. Decorative: the button's name says it. */
function CopyIcon({ done }: { done: boolean }) {
  return <Icon name={done ? 'tick16' : 'copy16'} size="css" className={styles.icon} />
}
