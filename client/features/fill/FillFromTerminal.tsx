import { useState } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { TerminalSnapshot } from '../../../shared/schemas/terminal.ts'
import { bindingOf, type PlanFill } from '../../../shared/terminal-fill.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { readTerminal } from '../terminal/api.ts'
import { TERMINAL_WORDS } from '../terminal/locale/index.ts'
import { BindAccount } from './BindAccount.tsx'
import { FillRows } from './FillRows.tsx'
import { FILL_WORDS } from './locale/index.ts'
import styles from './FillFromTerminal.module.css'

/**
 * **Filling a `#plan` from what MetaTrader holds** (day 18) — the control in the day's bar, and the panel
 * it opens.
 *
 * ## It opens a form. It does not write a card.
 *
 * `SPEC.md`'s own line decides this: *derive what is a function of recorded facts, record what was a
 * human decision.* MetaTrader supplies a plan card's **numbers**; it does not supply its **existence**. A
 * card that appears in the journal because a button was pressed is a fabricated record that looks exactly
 * like a real one (D-024, D-026, D-045). So `onFill` hands the numbers to the normal card form, he reads
 * them, and **he** saves.
 *
 * ## Why it reads here rather than from `#/terminal`
 *
 * A `#plan` needs an account, a day, a balance and thresholds, and `#/terminal` has none of them — it is
 * not account-scoped. Reading in the day view makes D-244's three states exactly per-account with nothing
 * to resolve, and leaves day 16's page and its specs untouched (D-242).
 *
 * Read on open and on "Read again", **never on a timer** (`PHASE2_MT5_FILL_SPEC.md` §10). Absence and
 * `unreadable` keep the separate words D-241 gave them: a defect is never shown as "MetaTrader isn't
 * running".
 */
interface FillFromTerminalProps {
  account: Account
  instruments: readonly Instrument[]
  /** Re-read the account after a binding is written, so the next fill sees it rather than asking again. */
  onBound: () => void
  onFill: (fill: PlanFill) => void
}

export function FillFromTerminal({ account, instruments, onBound, onFill }: FillFromTerminalProps) {
  const words = useWords(FILL_WORDS)
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button variant="ghost" size="sm" data-fill-from-terminal onClick={() => { setOpen(true) }}>
        {words.open}
      </Button>
      {open && (
        <FillPanel
          account={account}
          instruments={instruments}
          onBound={onBound}
          onFill={onFill}
          onClose={() => { setOpen(false) }}
        />
      )}
    </>
  )
}

/**
 * Split from the control so the terminal is read when the panel **opens**, not when the day renders. The
 * read is a `useResource` with no dependencies, so mounting is what starts it and "Read again" is what
 * repeats it — no timer, and nothing reads on its own (§10).
 */
function FillPanel({
  account,
  instruments,
  onBound,
  onFill,
  onClose,
}: FillFromTerminalProps & { onClose: () => void }) {
  const words = useWords(FILL_WORDS)
  const terminal = useWords(TERMINAL_WORDS)
  const common = useWords(COMMON_WORDS)
  const answer = useResource(readTerminal, [])
  const reading = answer.data?.reading ?? null

  return (
    <section className={styles.panel} aria-label={words.title} data-fill-panel>
      <header className={styles.head}>
        <h3 className={styles.title}>{words.title}</h3>
        <Button variant="ghost" size="sm" onClick={answer.reload} disabled={answer.loading}>
          {words.refresh}
        </Button>
        <Button variant="ghost" size="sm" onClick={onClose}>
          {words.close}
        </Button>
      </header>

      <p className={styles.muted}>{words.note}</p>

      {answer.error !== null ? (
        <p className={styles.error} role="alert">
          {answer.error}{' '}
          <Button variant="ghost" size="sm" onClick={answer.reload}>
            {common.tryAgain}
          </Button>
        </p>
      ) : answer.loading || reading === null ? (
        <p className={styles.muted}>{words.reading}</p>
      ) : reading.state === 'absent' ? (
        <p className={styles.muted} role="status">{terminal.absent[reading.reason]}</p>
      ) : reading.state === 'unreadable' ? (
        <p className={styles.error} role="alert">
          {terminal.unreadable} <bdi dir="ltr">{reading.detail}</bdi>
        </p>
      ) : (
        <Bound
          account={account}
          snapshot={reading.snapshot}
          instruments={instruments}
          onBound={onBound}
          onFill={onFill}
          onDecline={onClose}
        />
      )}
    </section>
  )
}

/**
 * **D-244's three states**, decided once for the snapshot rather than once per row: which account the
 * terminal is logged into is a fact about the terminal, not about any one order.
 *
 * `null` asks, explicitly and by name. Matching proceeds. **Not matching refuses** — the one place this
 * app blocks, in the owner's words: *a warning about his judgement never blocks; a mismatch between two
 * systems is not a judgement — it is an error, and it blocks.* Filling a prop journal from a demo terminal
 * is not a decision being recorded, it is data imported from the wrong machine, and it produces numbers
 * that look right with no recovery but noticing.
 *
 * `account_type` is deliberately not checked as well: if the login matches, the type matches by
 * definition.
 */
function Bound({
  account,
  snapshot,
  instruments,
  onBound,
  onFill,
  onDecline,
}: {
  account: Account
  snapshot: TerminalSnapshot
  instruments: readonly Instrument[]
  onBound: () => void
  onFill: (fill: PlanFill) => void
  onDecline: () => void
}) {
  const words = useWords(FILL_WORDS)
  const binding = bindingOf(account.mt5_account_number, snapshot.account.number)

  if (binding === 'mismatched') {
    return (
      <p className={styles.error} role="alert">
        {words.accountMismatch(String(account.mt5_account_number), String(snapshot.account.number))}
      </p>
    )
  }

  if (binding === 'unbound') {
    return <BindAccount account={account} terminal={snapshot.account} onBound={onBound} onDecline={onDecline} />
  }

  return <FillRows snapshot={snapshot} instruments={instruments} onFill={onFill} />
}
