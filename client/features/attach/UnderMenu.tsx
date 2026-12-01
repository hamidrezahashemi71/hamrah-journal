import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { PointMenu, type MenuPoint } from '../../design/index.ts'
import { UnderEntries } from './AttachControls.tsx'
import { ATTACH_WORDS } from './locale/index.ts'

/**
 * **A card's right-click menu** (UX-12 item 7, D-1115) — the same two entries its «…» holds, where the pointer is. Esc and a
 * press outside close it with nothing written; the keyboard goes to the card's own «…», whose entries these are.
 */
export function UnderMenu({ card, at, onClose }: { card: Card; at: MenuPoint; onClose: () => void }) {
  const words = useWords(ATTACH_WORDS)
  const toItsMenu = (): void => { document.querySelector<HTMLElement>(`li[data-card-id="${card.id}"] [data-card-menu]`)?.focus() }
  return (
    <PointMenu at={at} label={words.underMenu} onClose={onClose} onReturn={toItsMenu}>
      {/* The focus is put on the card's «…» before the form opens over the page, so closing the form gives it back there. */}
      <UnderEntries card={card} before={toItsMenu} />
    </PointMenu>
  )
}
