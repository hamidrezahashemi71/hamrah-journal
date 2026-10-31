import { useState } from 'react'

import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Tooltip } from '../../design/index.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { readAiPanelOpen, writeAiPanelOpen } from './box.ts'
import { ChatPanel } from './ChatPanel.tsx'
import { AI_CHAT_WORDS } from './locale/index.ts'
import styles from './AiChat.module.css'

/**
 * **«گفت‌وگو» as a floating button, on today's tab** (UX-7 item 5, D-850; owner, 2026-10-30) — in the bottom-start corner,
 * beside the sidebar's show/hide button (his plan-mode answer): over the rail's empty foot when the rail is shown, over
 * the page's margin when it is not. Above the toasts; never over a card's actions, which sit at the header's other end.
 * It reads nothing until he opens the panel; open or closed is remembered per browser. «ساخت #plan» from the panel
 * closes it before the plan form opens — never a modal over a modal (DS P4).
 */
export function ChatLauncher({ accountId, day, instruments, onPlan }: {
  accountId: string
  day: string
  instruments: readonly Instrument[]
  onPlan?: ((seed: CardSeed) => void) | undefined
}) {
  const words = useWords(AI_CHAT_WORDS)
  const [open, setOpen] = useState(() => readAiPanelOpen(() => window.localStorage))
  const show = (next: boolean): void => { writeAiPanelOpen(() => window.localStorage, next); setOpen(next) }
  const plan = onPlan === undefined ? undefined : (seed: CardSeed): void => { show(false); onPlan(seed) }
  return (
    <>
      <span className={styles.launcher}>
        <Tooltip text={words.open}>
          <Button variant="secondary" size="sm" aria-label={words.open} aria-haspopup="dialog" aria-expanded={open} onClick={() => { show(true) }} data-ai-launcher>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
            </svg>
            {words.title}
          </Button>
        </Tooltip>
      </span>
      {open && <ChatPanel key={`${accountId}/${day}`} accountId={accountId} day={day} instruments={instruments} onPlan={plan} onClose={() => { show(false) }} />}
    </>
  )
}
