import type { TerminalSnapshot } from '../../../shared/schemas/terminal.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Toolbar } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { readTerminal } from './api.ts'
import { TERMINAL_WORDS } from './locale/index.ts'
import { TerminalTable } from './TerminalTable.tsx'
import styles from './TerminalPage.module.css'

/**
 * **What the MetaTrader terminal holds, displayed and wired to nothing** (day 16, `#/terminal`).
 *
 * The read path end to end — connector, call, normalisation, transport, render — before any of it is allowed near
 * a card. If a number is wrong, it is wrong on this screen and not in a row. Nothing links here yet; he types the
 * address.
 *
 * Read when the page opens and when he asks again; never on a timer (`PHASE2_MT5_FILL_SPEC.md` §10). Absence is
 * said plainly and is not an error: most people who use this journal have no connector at all.
 */
export function TerminalPage() {
  const words = useWords(TERMINAL_WORDS)
  const common = useWords(COMMON_WORDS)
  const answer = useResource(readTerminal, [])
  const reading = answer.data?.reading ?? null

  return (
    <div className={styles.page}>
      <Toolbar title={words.title}>
        <Button variant="secondary" size="sm" onClick={answer.reload} disabled={answer.loading}>
          {words.refresh}
        </Button>
      </Toolbar>
      <div className={styles.body} aria-busy={answer.loading}>
        <p className={styles.muted}>{words.note}</p>

        {answer.error !== null ? (
          <p className={styles.error} role="alert">{answer.error}</p>
        ) : answer.loading || reading === null ? (
          <p className={styles.muted}>{words.reading}</p>
        ) : reading.state === 'absent' ? (
          <p className={styles.absent} role="status">{words.absent[reading.reason]}</p>
        ) : reading.state === 'unreadable' ? (
          <p className={styles.error} role="alert">
            {words.unreadable} <bdi dir="ltr" className={styles.detail}>{reading.detail}</bdi>
          </p>
        ) : (
          <Snapshot snapshot={reading.snapshot} />
        )}

        {answer.error !== null && (
          <Button variant="ghost" size="sm" onClick={answer.reload}>{common.tryAgain}</Button>
        )}
      </div>
    </div>
  )
}

function Snapshot({ snapshot }: { snapshot: TerminalSnapshot }) {
  const words = useWords(TERMINAL_WORDS)
  const { account } = snapshot

  return (
    <>
      <p className={styles.account}>
        <span>{words.account(String(account.number), account.company, account.server, account.currency)}</span>
        <span className={styles.mode} data-mode={account.trade_mode}>{words.mode[account.trade_mode]}</span>
      </p>
      <TerminalTable title={words.orders.title} empty={words.orders.empty} rows={snapshot.orders} />
      <TerminalTable title={words.positions.title} empty={words.positions.empty} rows={snapshot.positions} />
    </>
  )
}
