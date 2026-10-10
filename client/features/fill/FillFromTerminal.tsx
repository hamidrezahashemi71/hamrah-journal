import { useState, type ReactNode } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { TerminalSnapshot } from '../../../shared/schemas/terminal.ts'
import { bindingOf, type PlanFill } from '../../../shared/terminal-fill.ts'
import type { TradeFill } from '../../../shared/trade-fill.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { BelowBar, Button, Skeleton } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { readDeals, readTerminal } from '../terminal/api.ts'
import { TERMINAL_WORDS } from '../terminal/locale/index.ts'
import { BindAccount } from './BindAccount.tsx'
import { DealRows } from './DealRows.tsx'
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
  /**
   * The day's tab, which is what the deal list is read for — and **the day a filled card is filed under
   * stays his**: this is which history to show, never where the card lands (§5, and §6's date banner).
   */
  day: string
  /** The day's cards, so a deal can find the `#plan` its position was filled from (§13.2's slippage). */
  cards: readonly Card[]
  onDealFill: (fill: TradeFill, plans: readonly Card[]) => void
  /**
   * **How many cards have been written since this page loaded** (21C) — a dependency of the deals read,
   * not a number anything displays.
   *
   * Without it a deal he has just recorded keeps offering its button until he presses "Read again": the
   * verdicts come from the server, and a save changes neither the day nor the account. Bumping a counter
   * is how every other `useResource` in this app is told its data is stale (D-036: the caller says when,
   * because it is the only thing that knows). It is still not a timer — nothing re-reads on its own (§10).
   */
  writes: number
}

export function FillFromTerminal(props: FillFromTerminalProps) {
  const words = useWords(FILL_WORDS)
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button variant="ghost" size="sm" data-fill-from-terminal onClick={() => { setOpen(true) }}>
        {words.open}
      </Button>
      {open && (
        <BelowBar>
          <FillPanel {...props} onClose={() => { setOpen(false) }} />
        </BelowBar>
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
  day,
  cards,
  onDealFill,
  writes,
  onClose,
}: FillFromTerminalProps & { onClose: () => void }) {
  const words = useWords(FILL_WORDS)
  const terminal = useWords(TERMINAL_WORDS)
  const common = useWords(COMMON_WORDS)
  const answer = useResource(readTerminal, [])
  const reading = answer.data?.reading ?? null

  /**
   * **A second read, deliberately separate** (21B). `/snapshot` is what the terminal holds now and
   * `/deals` is what it did — two questions, and `#/terminal`'s page has no business asking the second.
   * Both are read on open and on "Read again", **never on a timer** (§10).
   *
   * Its account rides on the same connector lock as its deals, so the binding it reports cannot belong to
   * a different read than the rows — which is D-260's rule applied to a second pair of facts.
   *
   * **`writes` is the third dependency** (21C): a `#trade` saved from this panel changes which tickets are
   * spoken for, and only the server knows that (`ticketsHeldBy`). Re-reading is what lets the row say
   * *already recorded* with nothing pressed, with the verdict still computed in the one place the rule
   * lives. The snapshot above deliberately does not take it: a saved card does not change what the
   * terminal is holding.
   */
  const deals = useResource((signal) => readDeals(day, account.id, signal), [day, account.id, writes])

  const reload = (): void => {
    answer.reload()
    deals.reload()
  }

  return (
    <section className={styles.panel} aria-label={words.title} data-fill-panel>
      <header className={styles.head}>
        <h3 className={styles.title}>{words.title}</h3>
        <Button variant="ghost" size="sm" onClick={reload} disabled={answer.loading || deals.loading}>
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
          <Button variant="ghost" size="sm" onClick={reload}>
            {common.tryAgain}
          </Button>
        </p>
      ) : answer.loading || reading === null ? (
        <Skeleton variant="fill-rows" label={words.reading} />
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
          deals={
            deals.data === null || deals.data.reading.state !== 'present' ? null : (
              <DealRows
                offers={deals.data.offers}
                clock={deals.data.clock}
                clockFrom={deals.data.clock_from}
                omitted={deals.data.balance_deals_on_day}
                currency={account.currency}
                onFill={(fill) => { onDealFill(fill, cards) }}
              />
            )
          }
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
  deals,
}: {
  account: Account
  snapshot: TerminalSnapshot
  instruments: readonly Instrument[]
  onBound: () => void
  onFill: (fill: PlanFill) => void
  onDecline: () => void
  /** The executed deals, already judged — rendered only once the account matches, like the plan rows. */
  deals: ReactNode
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

  return (
    <>
      <FillRows snapshot={snapshot} instruments={instruments} onFill={onFill} />
      {deals}
    </>
  )
}
