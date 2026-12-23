import * as Collapsible from '@radix-ui/react-collapsible'
import { useDirection } from '@radix-ui/react-direction'
import { Fragment, useId, type ReactNode } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { DAY_CONTEXT_WORDS } from '../day-context/locale/index.ts'
import { DAY_STATUS_WORDS } from './locale/index.ts'
import type { DayStatusFacts } from './summary.ts'
import styles from './DayStatus.module.css'

/**
 * **«وضعیت روز» — everything between the month and the day's cards, as one accordion** (UX-6A item 1, D-809). Open,
 * it is the layout it replaced: the context and the mood, the histories, the sessions, the balance tile and its
 * reconcile badge, the news line, and the guard's strip with the sizing panel and the alerts. Folded, it is one line of
 * the three facts he trades by — the context, «فردا: …», the next release — and the cards start under it.
 *
 * The heading holds the toggle (the accordion pattern of `BackupPanel`, D-364), so «وضعیت روز» is what he presses and
 * what a screen reader names, with its state as `aria-expanded`. The state is the page's (`useDayStatusOpen`, remembered
 * per browser), because it also decides what sticks: folded, the header is compact and stays; open, it scrolls away.
 *
 * **Folded is hidden, never unmounted**: the strip inside holds the sizing panel and the lines whose state must stand
 * while he has it folded (the guard's own changes re-read the day from `DayGuardScope`, `useGuardChanges`).
 */
export function DayStatus({ facts, open, onOpenChange, children }: { facts: DayStatusFacts; open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  const words = useWords(DAY_STATUS_WORDS)
  const rtl = useDirection() === 'rtl'
  const headingId = useId()

  return (
    <Collapsible.Root open={open} onOpenChange={onOpenChange} asChild>
      <section className={styles.status} aria-labelledby={headingId} data-day-status={open ? 'open' : 'folded'}>
        <div className={styles.bar}>
          <h2 className={styles.title} id={headingId}>
            <Collapsible.Trigger className={styles.toggle}>
              <span className={styles.chevron} aria-hidden="true">{open ? '▾' : rtl ? '◂' : '▸'}</span>
              {words.title}
            </Collapsible.Trigger>
          </h2>
          {!open && <DayStatusLine facts={facts} />}
        </div>
        <Collapsible.Content forceMount className={styles.content}>
          {children}
        </Collapsible.Content>
      </section>
    </Collapsible.Root>
  )
}

/** The folded line: three facts — the pause first while there is one (PAUSE-1) — each in words; no colour carries a meaning (D-140). */
function DayStatusLine({ facts }: { facts: DayStatusFacts }) {
  const words = useWords(DAY_STATUS_WORDS)
  const contextWords = useWords(DAY_CONTEXT_WORDS)
  // A day naming more than one symbol says each one's call: «XAUUSD صعودی · US500 —» (DAY-SYMBOLS-1, D-1218).
  const contexts: [string, ReactNode][] = facts.contexts.length === 0
    ? [['context', facts.context === null ? words.contextUnset : contextWords.context[facts.context]]]
    : facts.contexts.map(({ symbol, context }) => [`context-${symbol}`, <><bdi dir="ltr">{symbol}</bdi> {context === null ? '—' : contextWords.context[context]}</>])
  const parts: [string, ReactNode][] = [
    ...(facts.pause === null ? [] : [['pause', facts.pause] as [string, ReactNode]]),
    ...contexts,
    ['tomorrow', facts.tomorrow === null ? words.tomorrow.none : words.tomorrow[facts.tomorrow]],
    ['news', facts.news.state === 'ahead' ? words.news.ahead(facts.news.minutes) : words.news[facts.news.state]],
  ]
  return (
    <p className={styles.line} data-day-status-line>
      {parts.map(([name, text], index) => (
        <Fragment key={name}>
          {index > 0 && <span className={styles.dot} aria-hidden="true">·</span>}
          {/* Each fact isolated: «News: ?» in English on a right-to-left page must not lend its «?» to its neighbour. */}
          <bdi dir="auto" data-day-status-fact={name.startsWith('context') ? 'context' : name} data-state={name === 'tomorrow' ? (facts.tomorrow ?? 'none') : undefined}>{text}</bdi>
        </Fragment>
      ))}
    </p>
  )
}
