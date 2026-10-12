import type { TerminalSnapshot } from '../../../shared/schemas/terminal.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Skeleton, Toolbar } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { readInstrumentSpecs, readTerminal } from './api.ts'
import { DefineSymbol } from './DefineSymbol.tsx'
import { InstrumentSpec } from './InstrumentSpec.tsx'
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
  /**
   * The specifications are read beside the snapshot rather than inside it: they are about the symbols the
   * **account this terminal is logged in to** defines (0027), which need no open order to be asked about. "Read again" re-reads both, so what is
   * on screen came from one press (`PHASE2_MT5_FILL_SPEC.md` §10 — never a timer).
   */
  const specs = useResource(readInstrumentSpecs, [])

  const reload = (): void => {
    answer.reload()
    specs.reload()
  }

  return (
    <div className={styles.page}>
      <Toolbar title={words.title}>
        <Button variant="secondary" size="sm" onClick={reload} disabled={answer.loading || specs.loading}>
          {words.refresh}
        </Button>
      </Toolbar>
      <div className={styles.body} aria-busy={answer.loading}>
        {/*
          A landmark of its own, because the specification sections below are landmarks too and both
          say their own absence. Without it "the page's status" means two different elements on a
          machine with no connector, and the day-16 specs could only assert the weaker "some element
          somewhere has this text". The region is what lets each say exactly one thing, exactly.
        */}
        <section className={styles.section} aria-label={words.title}>
          <p className={styles.muted}>{words.note}</p>

          {answer.error !== null ? (
            <p className={styles.error} role="alert">{answer.error}</p>
          ) : answer.loading || reading === null ? (
            <Skeleton variant="terminal-facts" label={words.reading} />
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
            <Button variant="ghost" size="sm" onClick={reload}>{common.tryAgain}</Button>
          )}
        </section>

        {/* Whose definitions follow, and the way to add one (INSTR-1) — only while the terminal answers: no login, no account. */}
        {reading?.state === 'present' && specs.data !== null && (
          <DefineSymbol account={specs.data.account} defined={specs.data.instruments.length} onDefined={specs.reload} />
        )}

        {(specs.data?.instruments ?? []).map((one) => (
          <InstrumentSpec key={one.instrument.symbol} answer={one} onConfirmed={specs.reload} />
        ))}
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
