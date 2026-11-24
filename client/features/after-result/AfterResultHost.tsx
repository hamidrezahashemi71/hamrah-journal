import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

import type { AfterResultFact, AfterResultQuestion } from '../../../shared/schemas/after-result.ts'
import { useDialogOpen } from '../../app/dialogOpen.ts'
import { useResource } from '../../app/useResource.ts'
import { readPending } from './api.ts'
import { AfterResultDialog } from './AfterResultDialog.tsx'
import { AfterResultHostContext, type AfterResultHostValue } from './facts.ts'
import { opensByItself, queueOf, stillMissing, withWritten, type Ask, type Written } from './flow.ts'
import { askPinnedOff, readSetAside, writeSetAside } from './setAside.ts'

/** How often the read is repeated while the page is shown, so a result the sync writes on any page is asked. */
const READ_EVERY_MS = 10_000
const NOTHING: readonly AfterResultFact[] = []
const NONE_ASIDE: ReadonlySet<string> = new Set()

/**
 * **The dialog after a result, above every page** (HOUG-1 items 1 + 6; the owner's Q1 and Q2 of 2026-11-19, D-1024).
 * Reads today's pending results — on its account, on every write the bus announces, when the tab is shown again, and
 * every ten seconds while it is shown (the guard's own poll lives in the day view only) — and opens the dialog by itself
 * when something is pending that he did not set aside and no other dialog is open; otherwise it waits (`opensByItself`).
 * The line under a result and the strip under «پایان روز» open it over the results they name (`openOver`).
 *
 * A GET only, so a page that shows nothing still sends nothing but GETs. Pinned off for the e2e harness: then it never
 * opens by itself and never repeats its read.
 */
export function AfterResultHost({ accountId, children }: { accountId: string | null; children: ReactNode }) {
  return accountId === null ? children : <Host accountId={accountId}>{children}</Host>
}

function Host({ accountId, children }: { accountId: string; children: ReactNode }) {
  const read = useResource((signal) => readPending(accountId, signal), [accountId], { refetch: 'on-day-change' })
  const [pinned] = useState(() => askPinnedOff(() => window.localStorage))
  useRepeatedRead(read.reload, !pinned)
  // What he answered here, kept above the dialog: until the read brings it, nothing answered is asked again.
  const [written, setWritten] = useState<Written>(new Map())
  const fromRead = read.data?.results ?? NOTHING
  const pending = useMemo(() => fromRead.filter((fact) => stillMissing(fact, written).length > 0), [fromRead, written])
  const day = read.data?.day ?? null
  // Read from this browser at each render — a few bytes — and drawn again after his close puts more aside.
  const [, reread] = useState(0)
  const setAside = day === null ? NONE_ASIDE : readSetAside(() => window.localStorage, accountId, day)
  const busy = useDialogOpen()
  const [ask, setAsk] = useState<Ask | null>(null)

  useEffect(() => {
    if (ask === null && opensByItself({ pending, setAside, busy, pinned })) setAsk({ mode: 'auto' })
  }, [ask, pending, setAside, busy, pinned])

  const openOver = useCallback((ids: readonly string[]) => { setAsk({ mode: 'over', ids }) }, [])
  const value = useMemo<AfterResultHostValue>(() => ({ pending, openOver }), [pending, openOver])
  const finish = useCallback(() => { setAsk(null) }, [])
  // By trade (UX-12 item 8): one answer reaches every trade of its screen, so each is marked answered.
  const onWritten = useCallback((tradeIds: readonly string[], question: AfterResultQuestion) => { setWritten((now) => withWritten(now, tradeIds, question)) }, [])
  const putAside = useCallback((ids: readonly string[]) => {
    if (day !== null) writeSetAside(() => window.localStorage, accountId, day, ids)
    reread((count) => count + 1)
  }, [accountId, day])

  return (
    <AfterResultHostContext value={value}>
      {children}
      {ask !== null && (
        <AfterResultDialog accountId={accountId} queue={queueOf(pending, setAside, ask)} written={written} onWritten={onWritten} onFinished={finish} onSetAside={putAside} />
      )}
    </AfterResultHostContext>
  )
}

/** The read again every `READ_EVERY_MS` while the page is shown, and at once when it is shown again. */
function useRepeatedRead(reload: () => void, on: boolean): void {
  useEffect(() => {
    if (!on) return
    const shown = (): boolean => document.visibilityState === 'visible'
    const timer = window.setInterval(() => { if (shown()) reload() }, READ_EVERY_MS)
    const onVisible = (): void => { if (shown()) reload() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [reload, on])
}
