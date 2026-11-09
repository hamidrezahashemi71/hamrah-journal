import { useDirection } from '@radix-ui/react-direction'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { CONTEXT_QUESTIONS, type ContextAnswer, type ContextAnswers } from '../../../shared/schemas/trade-context.ts'
import { isOpenTrade } from '../../../shared/trade-open.ts'
import { useDialogOpen } from '../../app/dialogOpen.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useToast } from '../../design/index.ts'
import { isBareKey } from '../cards/keymap.ts'
import { useSettlingCards } from '../cards/settlements/settlements.ts'
import { useContextAnswers } from './answers.ts'
import { submitContext } from './api.ts'
import { ContextLineText, OfferRow, QuestionSlide } from './ContextViews.tsx'
import { backArrowOf, flowFrom, isAsked, keyOf, readDrafts, stepFlow, submissionOf, withDraft, writeDrafts, type Flow, type FlowEvent } from './flow.ts'
import { TRADE_CONTEXT_WORDS } from './locale/index.ts'

const storage = () => window.localStorage
const NO_ANSWERS: readonly ContextAnswer[] = []

/**
 * **Holden's five questions under an open #trade, once** (SMB7-B, the owner's SMB7 ruling 5b, D-936). Built by the list
 * (never on a mechanical row), placed by the trade's view under its card; it names no kind — the registry's
 * `contextAsk` says which cards ask. It offers itself as one row while MetaTrader holds the trade open (R1), and opens
 * only on his press: never a dialog, never by itself, and not drawn at all while a dialog of the journal is open — its
 * order entry (S5, D-921). «شروع» moves the focus into the first question; 1 / 2 / 3 answer, the arrows step, Esc folds
 * it back to the row with his answers kept in this browser; the fifth answer saves (R3), «رد کردن» saves the rest as
 * SKIPPED. Once written, the card's line says them and nothing here is drawn again.
 */
export function ContextAsk({ card }: { card: Card }) {
  return getCardKind(card.kind).contextAsk === 'none' ? null : <Asking card={card} />
}

function Asking({ card }: { card: Card }) {
  const words = useWords(TRADE_CONTEXT_WORDS)
  const direction = useDirection() === 'rtl' ? 'rtl' : 'ltr' // the page's, as the read screen's walk reads it
  const answered = useContextAnswers(card.id) !== null
  const open = isOpenTrade(card, useSettlingCards(card.id))
  const busy = useDialogOpen()
  const say = useToast()
  const [drafts, setDrafts] = useState(() => readDrafts(storage))
  const [flow, setFlow] = useState<Flow | null>(null)
  const [saving, setSaving] = useState(false)
  const slide = useRef<HTMLDivElement>(null)
  const start = useRef<HTMLButtonElement>(null)
  const wasAsking = useRef(false)
  const draft = drafts[card.id] ?? NO_ANSWERS
  const asking = flow !== null

  // Into the question on «شروع»; back to the row's button on Esc — the keyboard is never left on nothing.
  useEffect(() => {
    if (asking) slide.current?.focus()
    else if (wasAsking.current) start.current?.focus()
    wasAsking.current = asking
  }, [asking])

  if (!isAsked({ asks: true, open, answered, started: asking || draft.length > 0, busy })) return null

  const keep = (answers: readonly ContextAnswer[] | null): void => {
    const next = withDraft(drafts, card.id, answers)
    setDrafts(next)
    writeDrafts(storage, next)
  }

  async function send(answers: ContextAnswers): Promise<void> {
    setSaving(true)
    try {
      const outcome = await submitContext(card.id, answers)
      keep(null)
      const skipped = CONTEXT_QUESTIONS.every((question) => answers[question] === 'SKIPPED')
      say({ key: 'trade-context', tone: outcome === 'ALREADY' ? 'info' : 'success', text: outcome === 'ALREADY' ? words.already : skipped ? words.skipped : words.saved })
    } catch {
      say({ key: 'trade-context', tone: 'error', text: words.saveError }) // the draft stays, and so do the questions (UX rule 4)
    }
    setSaving(false)
  }

  const step = (event: FlowEvent): void => {
    if (flow === null || saving) return
    const next = stepFlow(flow, event)
    setFlow(next.flow)
    keep(next.flow.answers)
    if (next.submit !== null) void send(next.submit)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!isBareKey(event)) return
    const key = keyOf(event, direction)
    if (key === null) return
    event.preventDefault()
    event.stopPropagation()
    if (key.type === 'later') setFlow(null)
    else step(key)
  }

  if (flow === null) {
    return <OfferRow words={words} resumable={draft.length > 0} saving={saving} startRef={start} onStart={() => { setFlow(flowFrom(draft)) }} onSkip={() => { void send(submissionOf(draft)) }} />
  }
  return (
    <QuestionSlide words={words} flow={flow} back={backArrowOf(direction)} saving={saving} slideRef={slide} onKeyDown={onKeyDown}
      onAnswer={(value) => { step({ type: 'answer', value }) }} onSkip={() => { void send(submissionOf(flow.answers)) }} />
  )
}

/** **The card's one read-only line** of his five, once written — nothing for a trade never asked (SMB7-B). */
export function ContextLine({ cardId }: { cardId: string }) {
  const words = useWords(TRADE_CONTEXT_WORDS)
  const answers = useContextAnswers(cardId)
  return answers === null ? null : <ContextLineText words={words} answers={answers} />
}
