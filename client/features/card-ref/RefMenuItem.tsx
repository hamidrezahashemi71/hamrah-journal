import type { Card } from '../../../shared/schemas/card.ts'
import { writeToClipboard } from '../../app/clipboard.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { HeaderMenuAction, HeaderMenuSeparator, useToast } from '../../design/index.ts'
import { CARD_REF_WORDS } from './locale/index.ts'

/**
 * **What one press puts on the clipboard: `#N-7K3QM`** (NOTE-1B, D-975) — the form «گفت‌وگو» resolves, so a paste there
 * names the card; day.md prints the id beside each card, so Claude finds it there too.
 */
export const refToCopy = (ref: string): string => `#${ref}`

/**
 * **A card's reference id, collapsed in its «…», one press to copy** (NOTE-1B, D-975; the owner's NOTE-1 item 2). Nothing
 * else on the card's face changes. Shown on every kind — the «…» is each kind's (`TagMenu`); a card with no ref (only
 * an older backup's, before the restore gives one) shows nothing. A copy that fails says so: silence would leave him
 * pasting whatever the clipboard held before (`writeToClipboard`).
 */
export function RefMenuItem({ card }: { card: Pick<Card, 'id' | 'ref'> }) {
  const words = useWords(CARD_REF_WORDS)
  const say = useToast()
  const ref = card.ref
  if (ref === null) return null

  async function copy(text: string): Promise<void> {
    const outcome = await writeToClipboard(refToCopy(text))
    say(outcome === 'copied' ? { key: `card-ref-${card.id}`, tone: 'success', text: words.copied(text) } : { key: `card-ref-${card.id}`, tone: 'error', text: words.failed })
  }

  return (
    <>
      <HeaderMenuSeparator />
      <HeaderMenuAction onSelect={() => { void copy(ref) }} data-card-ref={ref}>
        {words.copy(ref)}
      </HeaderMenuAction>
    </>
  )
}
