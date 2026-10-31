import { useRef, useState } from 'react'

import { morningSymbolOf } from '../../../shared/ai/morning.ts'
import type { AiStreamEvent } from '../../../shared/ai/wire.ts'
import { definitionFor } from '../../../shared/instrument-definition.ts'
import type { AiMessage } from '../../../shared/schemas/ai-thread.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useMinuteNow } from '../../app/clock/useMinuteNow.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, useToast } from '../../design/index.ts'
import { commitImages } from '../cards/images/api.ts'
import type { PendingImage } from '../cards/images/staged.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { SideBox } from '../side-column/SideBox.tsx'
import { PAGE_COMMIT } from '../../app/page-commit.ts'
import { askAi, makeEveningDraft, makeMorningCard, readAiToday, readServerCommit, saveAnswerAsAnalysis } from './api.ts'
import { AiComposer } from './AiComposer.tsx'
import {
  answerOf, boxView, eveningAnswerAt, eveningOpen, eveningRefusalText, isEveningMark, morningRefusalText, morningSymbolBefore, readAiOpen,
  serverOlderThanPage, tokens, writeAiOpen,
} from './box.ts'
import { EveningAnswer } from './EveningAnswer.tsx'
import { MorningAnswer } from './MorningAnswer.tsx'
import { PlanOfferButtons } from '../plan-build/PlanOfferButtons.tsx'
import { imageOf } from './images.ts'
import { AI_CHAT_WORDS } from './locale/index.ts'
import styles from './AiChat.module.css'

/**
 * **«گفت‌وگو» — Claude beside today** (AI-1A, D-795…): in the side column under the waiting list, today's tab only. The
 * meter in its heading; the day's conversation, dense; the gate he would ask under, or why the box is shut — the
 * thread stays readable when it is. An answer streams in place, quietly. Each answer offers «ذخیره به‌عنوان #analysis»
 * and, when it holds a scenario that reads, «ساخت #plan» — nothing is written until he clicks, and the plan only on his
 * Ctrl+Enter in its form. The server judges every question again: what this box shows never opens a closed gate.
 * A card written, or an answer not saved, is a toast (D-818); why a question or a morning card was refused stays here.
 */
export function AiBox({ accountId, day, instruments, onPlan, onSaved }: {
  accountId: string
  day: string
  instruments: readonly Instrument[]
  /** The calculator's path into a seeded #plan form (PLAN-1): absent while no kind takes one. */
  onPlan?: ((seed: CardSeed) => void) | undefined
  /** A card was written: the day re-reads. */
  onSaved: () => void
}) {
  const words = useWords(AI_CHAT_WORDS)
  const minute = useMinuteNow()
  const [open, setOpen] = useState(() => readAiOpen(() => window.localStorage))
  const today = useResource((signal) => readAiToday(accountId, signal), [accountId, day, Math.floor(minute / 60_000)])
  const [streaming, setStreaming] = useState<{ question: string; images: number; text: string } | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const say = useToast()
  const [round, setRound] = useState(0)
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set())
  const [making, setMaking] = useState(false)
  const [drafting, setDrafting] = useState(false)
  /** The screenshots each answer's question carried, for its «ذخیره» — this page's memory only (D-797). */
  const sent = useRef(new Map<string, readonly PendingImage[]>())
  const view = boxView(today.data, streaming !== null)
  // Asked only when the line could be shown — a box with a key and a server that answers asks nothing more of it.
  const mayBeOld = today.error !== null || view.reason === 'NO_KEY'
  const serverCommit = useResource((signal) => (mayBeOld ? readServerCommit(signal) : Promise.resolve(null)), [mayBeOld ? 1 : 0])
  const restart = mayBeOld && serverOlderThanPage(PAGE_COMMIT, serverCommit.data ?? null)
  const toggle = (next: boolean): void => { writeAiOpen(() => window.localStorage, next); setOpen(next) }

  async function send(text: string, images: readonly PendingImage[]): Promise<boolean> {
    setSaid(null)
    setStreaming({ question: text, images: images.length, text: '' })
    let answered = false
    try {
      const encoded = await Promise.all(images.map((image) => imageOf(image.file)))
      await askAi(accountId, { text, images: encoded }, (event: AiStreamEvent) => {
        if (event.type === 'delta') setStreaming((was) => (was === null ? was : { ...was, text: was.text + event.text }))
        else if (event.type === 'refused') setSaid(words.reasons[event.reason])
        else {
          answered = true
          sent.current.set(event.message.id, images)
          if (event.failure !== null) setSaid(words.reasons[event.failure])
        }
      })
    } catch {
      setSaid(words.reasons.OTHER)
    }
    setStreaming(null)
    if (answered) setRound((was) => was + 1)
    today.reload()
    return answered
  }

  async function saveAnalysis(message: AiMessage): Promise<void> {
    setSaving((was) => new Set(was).add(message.id))
    try {
      const { card, revision } = await saveAnswerAsAnalysis(message.id)
      await commitImages(card.id, sent.current.get(message.id) ?? [], [], () => undefined, revision)
      onSaved()
    } catch {
      say({ key: `ai-save-${message.id}`, tone: 'error', text: words.saveError })
    }
    setSaving((was) => new Set([...was].filter((id) => id !== message.id)))
    today.reload()
  }

  /** «کارت صبح» (AI-1B): the server's own steps; the card lands in the day (a toast says so), or one line says why not. */
  async function morningCard(): Promise<void> {
    setSaid(null)
    setMaking(true)
    try {
      const outcome = await makeMorningCard(accountId)
      if (outcome.state === 'made') {
        say({ key: 'ai-morning', tone: 'success', text: words.morning.made })
        onSaved()
      } else setSaid(morningRefusalText(outcome.refusal, words))
    } catch {
      setSaid(words.reasons.OTHER)
    }
    setMaking(false)
    today.reload()
  }

  /** «پیش‌نویس مرور» (AI-1C): the server's own steps; the draft waits for the day review's form, or one line says why not. */
  async function eveningDraft(): Promise<void> {
    setSaid(null)
    setDrafting(true)
    try {
      const outcome = await makeEveningDraft(accountId)
      if (outcome.state === 'made') {
        say({ key: 'ai-evening', tone: 'success', text: words.evening.made })
        onSaved()
      } else setSaid(eveningRefusalText(outcome.refusal, words))
    } catch {
      setSaid(words.reasons.OTHER)
    }
    setDrafting(false)
    today.reload()
  }

  const meter = today.data?.meter
  const thread = today.data?.thread ?? []
  const morningOpen = view.canSend && (view.gate === 'MORNING' || view.gate === 'ANY') && !making
  const morningLine = today.data?.morning == null || said !== null ? null : morningRefusalText(today.data.morning, words)
  const eveningLine = today.data?.evening == null || said !== null ? null : eveningRefusalText(today.data.evening, words)
  return (
    <SideBox marker="data-ai-box" title={words.title} closeLabel={words.close} railLabel={words.rail} open={open} onToggle={toggle}
      railCount={null}
      railIcon={<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>}>
      <div className={styles.box} data-ai-box-body>
        {meter !== undefined && (
          <div className={styles.head}>
            <p className={`${styles.meter} tabular`} dir="ltr" title={words.meterLabel} aria-label={words.meterLabel} data-ai-meter>{words.meter(tokens(meter.used), tokens(meter.budget))}</p>
            <Button size="sm" variant="ghost" disabled={!morningOpen} onClick={() => { void morningCard() }} data-ai-morning-button>
              {making ? words.morning.making : words.morning.button}
            </Button>
            <Button size="sm" variant="ghost" disabled={!eveningOpen(view, today.data) || drafting} onClick={() => { void eveningDraft() }} data-ai-evening-button>
              {drafting ? words.evening.making : words.evening.button}
            </Button>
          </div>
        )}
        {today.error !== null && <p className={styles.note} role="alert">{words.loadError}</p>}
        {restart && <p className={styles.note} role="alert" data-ai-restart>{words.restart}</p>}
        {view.expiresIn !== null && <p className={styles.note} data-ai-expires={view.expiresIn}>{words.expires(view.expiresIn)}</p>}
        {today.data !== null && today.data.thread.length === 0 && streaming === null && <p className={styles.note}>{words.empty}</p>}
        <ol className={styles.thread}>
          {thread.map((message, index) => {
            const morningOf = morningSymbolBefore(thread, index)
            if (morningOf !== null) return <MorningAnswer key={message.id} accountId={accountId} message={message} symbol={morningOf} instruments={instruments} onPlan={onPlan} />
            if (eveningAnswerAt(thread, index)) return <EveningAnswer key={message.id} message={message} />
            if (isEveningMark(message)) return <li key={message.id} className={styles.mine} dir="auto" data-ai-evening-question>{words.evening.question}</li>
            const asked = message.role === 'USER' ? morningSymbolOf(message.body) : null
            if (asked !== null) return <li key={message.id} className={styles.mine} dir="auto" data-ai-morning-question>{words.morning.question(asked)}</li>
            return <Row key={message.id} accountId={accountId} message={message} saving={saving.has(message.id)} instruments={instruments} onPlan={onPlan} onSave={() => void saveAnalysis(message)} />
          })}
          {streaming !== null && (
            <>
              <li className={styles.mine} dir="auto">{streaming.question}{streaming.images > 0 && <span className={styles.meta}> · {words.images(streaming.images)}</span>}</li>
              <li className={styles.answer} dir="auto" aria-live="polite" data-ai-streaming>{streaming.text}<span className={styles.caret} aria-hidden="true" /></li>
            </>
          )}
        </ol>
        {said !== null && <p className={styles.note} role="alert" data-ai-said>{said}</p>}
        {morningLine !== null && <p className={styles.note} data-ai-morning-note>{morningLine}</p>}
        {eveningLine !== null && <p className={styles.note} data-ai-evening-note>{eveningLine}</p>}
        <p className={styles.gate} data-ai-gate={view.gate ?? view.reason ?? ''}>
          {view.reason !== null && view.reason !== 'BUSY' ? words.reasons[view.reason] : view.gate !== null ? words.gates[view.gate] : ''}
        </p>
        {today.data !== null && <AiComposer key={round} accountId={accountId} day={day} disabled={!view.canSend} onSend={send} />}
      </div>
    </SideBox>
  )
}

/**
 * One message: his question, or Claude's answer with its two buttons. «ساخت #plan» builds the plan from the bar pack
 * (PLAN-3, D-839) — the scenario's side and level, never Claude's own stop and target.
 */
function Row({ accountId, message, saving, instruments, onPlan, onSave }: {
  accountId: string
  message: AiMessage
  saving: boolean
  instruments: readonly Instrument[]
  onPlan?: ((seed: CardSeed) => void) | undefined
  onSave: () => void
}) {
  const words = useWords(AI_CHAT_WORDS)
  if (message.role === 'USER') {
    return <li className={styles.mine} dir="auto">{message.body}{message.image_count > 0 && <span className={styles.meta}> · {words.images(message.image_count)}</span>}</li>
  }
  const { text, scenario } = answerOf(message)
  // Offered only for a symbol this account defines: anything else the press could only refuse.
  const offer = scenario === null || definitionFor(instruments, scenario.symbol) === null ? null : { holds: 'SCENARIO' as const, symbol: scenario.symbol, scenario }
  return (
    <li className={styles.answer} data-ai-answer={message.outcome ?? ''}>
      <div dir="auto" className={styles.text}>{text}</div>
      {message.outcome === 'FAILED' && <span className={styles.meta}>{words.failed}</span>}
      {message.outcome === 'ANSWERED' && (
        <span className={styles.actions}>
          {message.saved_card_id === null
            ? <Button size="sm" variant="ghost" disabled={saving} onClick={onSave} data-ai-save>{words.saveAnalysis}</Button>
            : <span className={styles.meta} data-ai-saved>{words.saved}</span>}
          {offer !== null && onPlan !== undefined && <PlanOfferButtons accountId={accountId} source={{ message_id: message.id }} offer={offer} instruments={instruments} onPlan={onPlan} />}
        </span>
      )}
    </li>
  )
}
