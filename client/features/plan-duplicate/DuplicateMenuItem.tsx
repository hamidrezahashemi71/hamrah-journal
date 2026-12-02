import { useEffect, useState } from 'react'

import { isDuplicable } from '../../../shared/card-kinds/duplicate.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { DuplicateOffer } from '../../../shared/schemas/plan-duplicate.ts'
import { useErrorText, useLanguage, useWords } from '../../app/locale/useWords.ts'
import { HeaderMenuAction, HeaderMenuNote, HeaderMenuSeparator, UNDO_TOAST_MS, useHeaderMenuClose, useToast } from '../../design/index.ts'
import { isPausedRefusal, usePausedRefusalText, usePlanBirth } from '../day-pause/index.ts'
import { duplicatePlan, readDuplicateOffer, takeBackDuplicate } from './api.ts'
import { PLAN_DUPLICATE_WORDS } from './locale/index.ts'

/**
 * **«تکثیر» — the first entry of a #plan's «…»** (PLAN-DUP-1, D-1116; the owner's rulings of 2026-11-25): one press, no form — a new
 * open plan with every field of this one, drawn under it, never sent — and a toast with «واگرد» for fifteen seconds (P5).
 *
 * Whether it is offered is the server's to say (the executor's own reader), asked as the menu opens: shut until it answers,
 * so the entry never appears under the pointer; not offered, it stays shut with the reason under it. The press judges again.
 * **While the day is paused** (PAUSE-1, D-1124) it is shut with the pause's sentence; the menu stays open while a press is
 * answered, so a 409 `PAUSED` the page did not see coming is said there, inline — never a toast of English.
 */
export function DuplicateMenuItem({ card }: { card: Card }) {
  return isDuplicable(card.kind) ? <Offered card={card} /> : null
}

function Offered({ card }: { card: Card }) {
  const words = useWords(PLAN_DUPLICATE_WORDS)
  const language = useLanguage()
  const errorText = useErrorText()
  const say = useToast()
  const [offer, setOffer] = useState<DuplicateOffer | null>(null)
  const paused = usePlanBirth(card.account_id)
  const pausedText = usePausedRefusalText(card.account_id)
  const [refused, setRefused] = useState<string | null>(null)
  const close = useHeaderMenuClose()
  useEffect(() => {
    const abort = new AbortController()
    readDuplicateOffer(card.id, abort.signal).then(setOffer, () => undefined) // unread stays shut: never offered by a guess
    return () => { abort.abort() }
  }, [card.id])

  const takeBack = (made: Card): void => {
    takeBackDuplicate(made.id).then(
      () => { say({ key: `duplicate-${made.id}`, tone: 'info', text: words.undone }) },
      (cause: unknown) => { say({ key: `duplicate-${made.id}`, tone: 'error', text: errorText(cause, words.undoError) }) },
    )
  }
  const press = (): void => {
    duplicatePlan(card.id, language).then(
      (made) => {
        close()
        say({
          key: `duplicate-${made.id}`, tone: 'success', text: made.attached_to_card_id === null ? words.madeToday : words.made,
          action: { label: words.undo, onPress: () => { takeBack(made) } }, lifeMs: UNDO_TOAST_MS,
        })
      },
      (cause: unknown) => {
        if (isPausedRefusal(cause)) return void setRefused(pausedText(cause)) // inline; the menu stays open
        close()
        say({ key: `duplicate-of-${card.id}`, tone: 'error', text: errorText(cause, words.saveError) })
      },
    )
  }

  return <DuplicateEntry offer={offer} paused={paused ?? refused} onPress={press} />
}

/** What it draws for an answer, or for none yet, and while the day is paused (its sentence) — what the unit test holds. */
export function DuplicateEntry({ offer, paused = null, onPress }: { offer: DuplicateOffer | null; paused?: string | null; onPress: () => void }) {
  const words = useWords(PLAN_DUPLICATE_WORDS)
  return (
    <>
      <HeaderMenuAction closes="when-answered" disabled={offer?.offered !== true || paused !== null} onSelect={onPress}
        data-duplicate={paused !== null ? 'paused' : offer === null ? 'asking' : offer.offered ? 'offered' : offer.why}>
        {words.duplicate}
      </HeaderMenuAction>
      {paused !== null && <HeaderMenuNote role="alert">{paused}</HeaderMenuNote>}
      {paused === null && offer !== null && !offer.offered && <HeaderMenuNote>{words.why[offer.why]}</HeaderMenuNote>}
      <HeaderMenuSeparator />
    </>
  )
}
