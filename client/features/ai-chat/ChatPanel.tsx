import { useEffect, useRef, useState } from 'react'

import { morningSymbolOf } from '../../../shared/ai/morning.ts'
import type { AiStreamEvent } from '../../../shared/ai/wire.ts'
import type { AiMessage } from '../../../shared/schemas/ai-thread.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useMinuteNow } from '../../app/clock/useMinuteNow.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Dialog, useToast } from '../../design/index.ts'
import { commitImages } from '../cards/images/api.ts'
import type { PendingImage } from '../cards/images/staged.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { PAGE_COMMIT } from '../../app/page-commit.ts'
import { askAi, makeEveningDraft, makeMorningCard, readAiToday, readServerCommit, saveAnswerAsAnalysis } from './api.ts'
import { AiComposer } from './AiComposer.tsx'
import {
  boxView, eveningAnswerAt, eveningOpen, eveningRefusalText, isEveningMark, morningRefusalText, morningSymbolBefore, refusedLine, serverOlderThanPage, tokens,
} from './box.ts'
import { ChatRow } from './ChatRow.tsx'
import { EveningAnswer } from './EveningAnswer.tsx'
import { MorningAnswer } from './MorningAnswer.tsx'
import { imageOf } from './images.ts'
import { AI_CHAT_WORDS } from './locale/index.ts'
import styles from './AiChat.module.css'

/**
 * **«گفت‌وگو» — Claude over today, as a desktop chat** (AI-1A, D-795…; a panel since UX-7 item 5, D-850). The meter
 * and «کارت صبح» / «پیش‌نویس مرور» at its head; the day's conversation filling it, an answer streaming in place and the
 * thread following it down; the gate one calm line above the composer, which stays his to write in (only sending
 * waits). Each answer offers «ذخیره به‌عنوان #analysis» and, with a scenario that reads, «ساخت #plan» — nothing is
 * written until he clicks. The server judges every question again: what this panel shows never opens a closed gate.
 * A card written, or an answer not saved, is a toast (D-818); why a question or a morning card was refused stays here.
 * Esc and × close it — his question is a draft already (UX rule 4), so nothing asks.
 */
export function ChatPanel({ accountId, day, instruments, onPlan, onClose }: {
  accountId: string
  day: string
  instruments: readonly Instrument[]
  /** The plan form, seeded — the caller closes this panel first, so no modal opens over a modal (DS P4). */
  onPlan?: ((seed: CardSeed) => void) | undefined
  onClose: () => void
}) {
  const words = useWords(AI_CHAT_WORDS)
  const minute = useMinuteNow()
  const today = useResource((signal) => readAiToday(accountId, signal), [accountId, day, Math.floor(minute / 60_000)], { refetch: 'on-day-change' })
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
  // Asked only when the line could be shown — a panel with a key and a server that answers asks nothing more of it.
  const mayBeOld = today.error !== null || view.reason === 'NO_KEY'
  const serverCommit = useResource((signal) => (mayBeOld ? readServerCommit(signal) : Promise.resolve(null)), [mayBeOld ? 1 : 0])
  const restart = mayBeOld && serverOlderThanPage(PAGE_COMMIT, serverCommit.data ?? null)

  const thread = today.data?.thread ?? []
  // The thread follows the newest line, as a chat does: a new message, or an answer as it streams in.
  const threadRef = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const element = threadRef.current
    if (element !== null) element.scrollTop = element.scrollHeight
  }, [thread.length, streaming?.text])

  async function send(text: string, images: readonly PendingImage[]): Promise<boolean> {
    setSaid(null)
    setStreaming({ question: text, images: images.length, text: '' })
    let answered = false
    try {
      const encoded = await Promise.all(images.map((image) => imageOf(image.file)))
      await askAi(accountId, { text, images: encoded }, (event: AiStreamEvent) => {
        if (event.type === 'delta') setStreaming((was) => (was === null ? was : { ...was, text: was.text + event.text }))
        else if (event.type === 'refused') setSaid(refusedLine(event, words))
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
    } catch {
      say({ key: `ai-save-${message.id}`, tone: 'error', text: words.saveError })
    }
    setSaving((was) => new Set([...was].filter((id) => id !== message.id)))
  }

  /** «کارت صبح» (AI-1B) or «پیش‌نویس مرور» (AI-1C): the server's own steps; a toast says it was made, one line why not. */
  async function make<R>(which: 'morning' | 'evening', busy: (on: boolean) => void, request: () => Promise<{ state: 'made' } | { state: 'refused'; refusal: R }>, refusalText: (refusal: R) => string): Promise<void> {
    setSaid(null)
    busy(true)
    try {
      const outcome = await request()
      if (outcome.state === 'made') say({ key: `ai-${which}`, tone: 'success', text: words[which].made })
      else setSaid(refusalText(outcome.refusal))
    } catch {
      setSaid(words.reasons.OTHER)
    }
    busy(false)
  }
  const morningCard = () => make('morning', setMaking, () => makeMorningCard(accountId), (refusal) => morningRefusalText(refusal, words))
  const eveningDraft = () => make('evening', setDrafting, () => makeEveningDraft(accountId), (refusal) => eveningRefusalText(refusal, words))

  const meter = today.data?.meter
  const morningOpen = view.canSend && (view.gate === 'MORNING' || view.gate === 'ANY') && !making
  const morningLine = today.data?.morning == null || said !== null ? null : morningRefusalText(today.data.morning, words)
  const eveningLine = today.data?.evening == null || said !== null ? null : eveningRefusalText(today.data.evening, words)
  return (
    <Dialog open size="chat" title={words.title} onClose={onClose}>
      <div className={styles.panel} data-ai-panel>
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
        {today.data !== null && thread.length === 0 && streaming === null && <p className={styles.note}>{words.empty}</p>}
        <ol className={styles.thread} ref={threadRef} data-ai-thread>
          {thread.map((message, index) => {
            const morningOf = morningSymbolBefore(thread, index)
            if (morningOf !== null) return <MorningAnswer key={message.id} accountId={accountId} message={message} symbol={morningOf} instruments={instruments} onPlan={onPlan} />
            if (eveningAnswerAt(thread, index)) return <EveningAnswer key={message.id} message={message} />
            if (isEveningMark(message)) return <li key={message.id} className={styles.mine} dir="auto" data-ai-evening-question>{words.evening.question}</li>
            const asked = message.role === 'USER' ? morningSymbolOf(message.body) : null
            if (asked !== null) return <li key={message.id} className={styles.mine} dir="auto" data-ai-morning-question>{words.morning.question(asked)}</li>
            return <ChatRow key={message.id} accountId={accountId} message={message} saving={saving.has(message.id)} instruments={instruments} onPlan={onPlan} onSave={() => void saveAnalysis(message)} />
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
        {today.data !== null && <AiComposer key={round} accountId={accountId} day={day} canSend={view.canSend} onSend={send} />}
      </div>
    </Dialog>
  )
}
