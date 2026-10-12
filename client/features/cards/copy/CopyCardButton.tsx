import { getCardKind } from '../../../../shared/card-kinds/index.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Button } from '../../../design/index.ts'
import { firstLineOf } from '../fold/CardSummary.tsx'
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
      onClick={() => { clipboard.copy({ cardId: card.id, firstLine: firstLineOf(card.body) ?? getCardKind(card.kind).hashtag }) }}
    >
      <CopyIcon done={waiting} />
    </Button>
  )
}

/** Two sheets, or a tick — `CopyFigure`'s drawing, in the text's colour. Decorative: the button's name says it. */
function CopyIcon({ done }: { done: boolean }) {
  return (
    <svg className={styles.icon} aria-hidden="true" focusable="false" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {done ? (
        <path d="M3 8.5l3 3 7-7" />
      ) : (
        <>
          <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
          <path d="M10.5 3.5v-.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h.5" />
        </>
      )}
    </svg>
  )
}
