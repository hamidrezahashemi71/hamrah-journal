import { useEffect, useRef } from 'react'

import { useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, InfoHint, Skeleton, useToast } from '../../../design/index.ts'
import { readExecutorAccount } from '../../plan-executor/api.ts'
import { GateLine, type GateMark } from '../../sizing/GateLine.tsx'
import { TERMINAL_WORDS } from '../locale/index.ts'
import { readChecklist, setAsideDeal } from './api.ts'
import { checkText } from './checkText.ts'
import { useConfirmedToast } from './useConfirmedToast.ts'
import { CHECKLIST_WORDS } from './locale/index.ts'
import { checklistRows, type CheckAction, type CheckRow } from './rows.ts'
import styles from './Checklist.module.css'

/**
 * **«آیا همه‌چیز وصل است؟»** — the top of the «متاتریدر» page (TERM-1 item 3, D-833): one row per thing, each with its
 * ✓ / ⚠ / ✖ and ONE action. Read when the page opens and on «خواندن دوباره» (`reads` moves), never on a timer.
 *
 * What the journal confirmed by itself on this read is said once, as a toast (D-834); the row then shows its evidence.
 * `focus` is the root-cause button's row (item 4): the page opens on it.
 */
const GLYPH: Readonly<Record<GateMark, string>> = { pass: '✓', warn: '⚠', shut: '✖' }

export function Checklist({ accountId, focus, reads, onReload }: { readonly accountId: string | null; readonly focus: 'instruments' | null; readonly reads: number; readonly onReload: () => void }) {
  const words = useWords(CHECKLIST_WORDS)
  const terminal = useWords(TERMINAL_WORDS)
  const say = useToast()
  const answer = useResource((signal) => readChecklist(accountId, signal), [accountId, reads])
  const boundId = answer.data?.bound?.id ?? null
  const executor = useResource((signal) => (boundId === null ? Promise.resolve(null) : readExecutorAccount(boundId, signal)), [boundId, reads])
  const list = useRef<HTMLDivElement>(null)

  useConfirmedToast(answer.data === null ? null : { confirmed: answer.data.auto.confirmed })

  useEffect(() => {
    if (focus !== 'instruments' || answer.data === null) return
    const row = list.current?.querySelector<HTMLElement>('[data-check^="instrument:"]')
    row?.scrollIntoView({ block: 'center' })
    row?.focus()
  }, [focus, answer.data])

  if (answer.error !== null) return <p className={styles.error} role="alert">{answer.error}</p>
  if (answer.data === null) return <Skeleton variant="terminal-facts" label={terminal.reading} />

  const data = answer.data
  const rows = checklistRows(data, executor.data, Date.now())
  const currency = data.bound?.currency ?? (data.reading.state === 'present' ? data.reading.snapshot.account.currency : '')

  async function setAside(action: Extract<CheckAction, { to: 'set-aside' }>): Promise<void> {
    try {
      await setAsideDeal(action.accountId, action.ticket)
      onReload()
    } catch {
      say({ key: 'checklist-set-aside', tone: 'error', text: words.instrument.setAsideFailed })
    }
  }

  return (
    <section className={styles.checklist} aria-label={words.title}>
      <div ref={list}>
        {rows.map((row: CheckRow) => (
          <div key={row.key} className={styles.row} tabIndex={row.key.startsWith('instrument:') ? -1 : undefined} data-check={row.key}>
            <GateLine mark={row.mark} gate={{ attribute: 'data-check-row', value: row.key }}>
              {GLYPH[row.mark]} <span className={styles.label}>{words.label[row.key.startsWith('instrument:') ? 'instrument' : (row.key as Exclude<keyof typeof words.label, 'instrument'>)]}</span>{' '}
              {checkText(row.say, words, currency, data.proving_minor)}
              {row.key.startsWith('instrument:') && <> <InfoHint text={words.instrument.hint} /></>}
            </GateLine>
            <RowAction action={row.action} onSetAside={(action) => { void setAside(action) }} />
          </div>
        ))}
      </div>
    </section>
  )
}

/** The row's one action — or nothing, when what to do is in MetaTrader and the row's own words say it. */
function RowAction({ action, onSetAside }: { readonly action: CheckAction; readonly onSetAside: (action: Extract<CheckAction, { to: 'set-aside' }>) => void }) {
  const words = useWords(CHECKLIST_WORDS)
  if (action.to === 'none') return null
  if (action.to === 'settings') {
    const href = `#/settings/${action.category}${action.accountId === null ? '' : `?account=${action.accountId}`}`
    return <a className={styles.action} href={href}>{words.settings[action.category]}</a>
  }
  return (
    <p className={styles.ask}>
      {words.instrument.ask} <Button variant="secondary" size="sm" onClick={() => { onSetAside(action) }}>{words.instrument.yes}</Button>
    </p>
  )
}
