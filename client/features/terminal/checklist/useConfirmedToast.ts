import { useEffect } from 'react'

import type { AutoConfirmed } from '../../../../server/terminal/instrument-auto.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { useToast } from '../../../design/index.ts'
import { CHECKLIST_WORDS } from './locale/index.ts'

/**
 * **"XAUUSD confirmed by itself" — once, for a read that wrote it** (TERM-1 item 2, D-834). The checklist's read and the
 * day sync's preview each answer what the journal confirmed on that read; the row then shows it with its evidence, so
 * this is the event and the row the state (UI_DESIGN_SYSTEM law 2). `answer` is the read itself: a new read, a new look.
 */
export function useConfirmedToast(answer: { readonly confirmed?: readonly AutoConfirmed[] } | null): void {
  const words = useWords(CHECKLIST_WORDS)
  const say = useToast()
  useEffect(() => {
    for (const one of answer?.confirmed ?? []) {
      say({ key: `instrument-confirmed-${one.symbol}`, tone: 'success', text: words.confirmed(one.symbol, String(one.from_login), one.ticket.replace(/^[A-Z]+:/, '')) })
    }
  }, [answer]) // a change of language must not raise it again: the read is what it is about
}
