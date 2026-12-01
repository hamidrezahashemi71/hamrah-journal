import { useState } from 'react'

import { getCardKind } from '../../../../shared/card-kinds/index.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import { useErrorText, useLanguage, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, useToast } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { DAY_TACK_WORDS } from '../../day-tack/index.ts'
import { getCardKindUi, kindChipOf } from '../kinds/index.ts'
import { CARDS_WORDS } from '../locale/index.ts'
import { readDeletedCards, restoreCard } from './api.ts'
import { DELETION_WORDS } from './locale/index.ts'
import { PermanentDeleteDialog } from './PermanentDeleteDialog.tsx'
import styles from './DeletedCards.module.css'

/**
 * **A day's deleted cards, on that day** (14e §3, D-218) — the way back to a card deleted yesterday, which no strip
 * can reach. He would look on the day he lost it, so that is where it is: no page, no route.
 *
 * Nothing at all on a day without any, so a normal day looks exactly as it did. Otherwise one quiet control says how
 * many, and reveals them under the day's cards — each **its own kind's View**, folded, dimmed and marked, with its
 * restore action where the kind puts its controls — beside it, since 14g, the only way to destroy one (D-224).
 * Rendering the real View keeps this file free of kind names and shows what the card was, a `#result`'s amount
 * included. Screenshots are not shown until it is restored.
 *
 * A `ul`, never an `ol`: the day's cards are the page's ordered list, and these are not among them. Remounted per
 * day by `key`, so the control starts closed on every day.
 *
 * **Several at once** (day 17 §3): each row can be selected, and one press destroys the selection with 14g's dialog
 * stating the totals across all of them. 14g §1's rule is unchanged — still only from here, still two acts — and
 * the friction that matters is the second confirmation, not repeating it once per card. A restore that fails is a
 * toast (D-818); the card stays in the list.
 */
interface DeletedCardsProps {
  accountId: string
  day: string
  /** `useCardDeletion`'s counter — a delete or a restore changes this list. */
  version: number
  currency: string
  instruments: readonly Instrument[]
  onRestored: () => void
  /** One or more destroyed for good: this list re-reads through `version`, and the page re-checks its balance (23B-2). */
  onDestroyed: () => void
}

export function DeletedCards({ accountId, day, version, currency, instruments, onRestored, onDestroyed }: DeletedCardsProps) {
  const deletionWords = useWords(DELETION_WORDS)
  const words = deletionWords.day
  const common = useWords(COMMON_WORDS)
  const deleted = useResource((signal) => readDeletedCards(accountId, day, signal), [accountId, day, version])
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [destroyingSelection, setDestroyingSelection] = useState(false)

  if (deleted.error !== null) {
    return (
      <p className={styles.error} role="alert">
        {deleted.error}{' '}
        <Button variant="ghost" size="sm" onClick={deleted.reload}>
          {common.tryAgain}
        </Button>
      </p>
    )
  }
  const cards = deleted.data ?? []
  if (cards.length === 0) return null

  // A card restored or destroyed elsewhere leaves the list; the selection follows it out rather than pointing at rows
  // that are no longer there.
  const chosen = cards.filter((card) => selected.has(card.id))

  function toggle(id: string, on: boolean): void {
    setSelected((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }

  return (
    <section className={styles.deleted} aria-label={words.list}>
      <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => { setOpen(!open) }}>
        {words.count(cards.length)}
      </Button>
      {open && (
        <>
          {chosen.length > 0 && (
            <div className={styles.selection}>
              <span className={styles.selectionCount}>{words.selectedCount(chosen.length)}</span>
              <Button variant="ghost" size="sm" onClick={() => { setDestroyingSelection(true) }}>
                {words.deleteSelected}
              </Button>
            </div>
          )}
          <ul className={styles.list}>
            {cards.map((card) => (
              <DeletedCard
                key={card.id}
                card={card}
                currency={currency}
                instruments={instruments}
                selected={selected.has(card.id)}
                onSelect={(on) => { toggle(card.id, on) }}
                onRestored={onRestored}
                onDestroyed={onDestroyed}
              />
            ))}
          </ul>
        </>
      )}
      {destroyingSelection && (
        <PermanentDeleteDialog
          cards={chosen}
          onPartlyDeleted={onDestroyed}
          onCancel={() => { setDestroyingSelection(false) }}
          onDeleted={() => {
            setDestroyingSelection(false)
            setSelected(new Set())
            onDestroyed()
          }}
        />
      )}
    </section>
  )
}

interface DeletedCardProps {
  card: Card
  currency: string
  instruments: readonly Instrument[]
  /** In the selection that one press would destroy (day 17 §3). */
  selected: boolean
  onSelect: (selected: boolean) => void
  onRestored: () => void
  /** Destroyed for good: only this list changes — the card was already off the day. */
  onDestroyed: () => void
}

function DeletedCard({ card, currency, instruments, selected, onSelect, onRestored, onDestroyed }: DeletedCardProps) {
  const words = useWords(DELETION_WORDS)
  const foldWords = useWords(CARDS_WORDS).fold
  const language = useLanguage()
  const tackWords = useWords(DAY_TACK_WORDS)
  const errorText = useErrorText()
  const [folded, setFolded] = useState(true)
  const [restoring, setRestoring] = useState(false)
  const say = useToast()
  const [destroying, setDestroying] = useState(false)
  const { View, Summary } = getCardKindUi(card.kind)

  async function restore(): Promise<void> {
    setRestoring(true)
    try {
      const { tack_dropped: untacked } = await restoreCard(card.id)
      if (untacked) say({ key: 'card-tack', tone: 'info', text: tackWords.notBack }) // its place was taken meanwhile: said, never silent (D-1117)
      onRestored()
    } catch (cause: unknown) {
      say({ key: `card-restore-${card.id}`, tone: 'error', text: errorText(cause, words.strip.error) })
      setRestoring(false)
    }
  }

  return (
    <li className={styles.item} data-deleted-card>
      <label className={styles.select}>
        <input type="checkbox" checked={selected} onChange={(event) => { onSelect(event.target.checked) }} />
        <span className={styles.marker}>{words.day.marker}</span>
      </label>
      <View
        card={card}
        definition={getCardKind(card.kind)}
        chip={kindChipOf(card.kind, language)}
        balanceAfterMinor={null}
        currency={currency}
        instruments={instruments}
        fold={{ shown: folded ? 'folded' : 'open', onOpenChange: (open) => { setFolded(!open) }, summary: <Summary card={card} />, label: folded ? foldWords.unfold : foldWords.fold }}
        actions={
          <>
            <Button variant="secondary" size="sm" disabled={restoring} onClick={() => void restore()}>
              {restoring ? words.strip.restoring : words.day.restore}
            </Button>
            {/* The second step (14g, D-224): only here, on a card already deleted — never on the day's own cards. */}
            <Button variant="ghost" size="sm" disabled={restoring} onClick={() => { setDestroying(true) }}>
              {words.permanent.open}
            </Button>
          </>
        }
      />
      {destroying && (
        <PermanentDeleteDialog
          cards={[card]}
          onCancel={() => { setDestroying(false) }}
          onDeleted={() => {
            setDestroying(false)
            onDestroyed()
          }}
        />
      )}
    </li>
  )
}
