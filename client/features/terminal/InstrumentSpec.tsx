import { useState, type ReactNode } from 'react'

import type { SpecField, SpecRefusal } from '../../../shared/instrument-spec.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { confirmInstrumentFromMt5, type InstrumentAnswer } from './api.ts'
import { ConfirmFromFill } from './ConfirmFromFill.tsx'
import { TERMINAL_WORDS } from './locale/index.ts'
import styles from './TerminalPage.module.css'

/**
 * **What the broker says a symbol is, beside what the journal uses** (day 19, `#/terminal`).
 *
 * `value_per_unit_minor` is the multiplier that turns every price distance in the journal into money, and
 * the risk figures are **derived, never stored** (D-003). So changing it does not change what the journal
 * records from now on — it changes the money at risk shown on cards already written. This screen exists to
 * make that visible before anything is pressed, and to refuse when the broker's own numbers do not agree.
 *
 * **The terminal proposes. He decides.** Nothing is read on a timer and nothing is written by arriving.
 */

/** One reading of this section's words, so its helpers share a type rather than restating one. */
function useSpecWords() {
  return useWords(TERMINAL_WORDS).spec
}

type SpecWords = ReturnType<typeof useSpecWords>

interface InstrumentSpecProps {
  readonly answer: InstrumentAnswer
  readonly onConfirmed: () => void
}

export function InstrumentSpec({ answer, onConfirmed }: InstrumentSpecProps) {
  const spec = useSpecWords()
  const { instrument, reading, comparison, cards_priced_by_it: affected } = answer

  return (
    <>
    <section className={styles.section} aria-label={`${spec.title} — ${instrument.symbol}`}>
      <h2 className={styles.heading}>
        {spec.title}
        <bdi dir="ltr" className={styles.ticket}>{instrument.symbol}</bdi>
        <span className={styles.count}>{spec.source[instrument.value_source]}</span>
        {/*
          Which terminal said so. `instruments` is global and a confirmation is not, so a row that
          claims to be broker-checked has to say by whom — otherwise a reader cannot tell that the
          cards it prices may have been written under an account whose login never confirmed it.
        */}
        {instrument.confirmed_login !== null && (
          <span className={styles.count}>{spec.checkedAgainst(String(instrument.confirmed_login))}</span>
        )}
      </h2>
      <p className={styles.muted}>{spec.note}</p>

      {reading.state === 'absent' ? (
        <p className={styles.absent} role="status">{spec.absent[reading.reason]}</p>
      ) : reading.state === 'refused' ? (
        // A refusal the broker's numbers forced, never shown as this app being broken (D-241).
        <p className={styles.absent} role="status">
          {spec.refused} <bdi dir="ltr" className={styles.detail}>{reading.detail}</bdi>
        </p>
      ) : reading.state === 'unreadable' ? (
        <p className={styles.error} role="alert">
          {spec.unreadable} <bdi dir="ltr" className={styles.detail}>{reading.detail}</bdi>
        </p>
      ) : comparison === null ? null : (
        <>
          {comparison.fields.length > 0 && <FieldTable fields={comparison.fields} />}
          {comparison.refusals.map((refusal) => (
            <p key={refusal.reason} className={styles.error} role="alert">{refusalText(refusal, spec)}</p>
          ))}
          {comparison.verdict === 'confirmable' ? (
            <Confirm symbol={instrument.symbol} onConfirmed={onConfirmed} />
          ) : (
            <Blocked affected={affected} />
          )}
        </>
      )}

    </section>

    {/*
      **The second control, and it is offered whatever the comparison above said** (day 20).

      That is the whole point of it. On his broker the comparison refuses and always will — the tick
      pair derives 1000 where the contract size derives 10000 (D-259) — so a control gated on that
      verdict would be a control he can never reach. A fill does not contradict itself.

      **A sibling section rather than a nested one**, which is not a styling preference: the day-16
      specs assert that the specification region's own `status` and `alert` say exactly one thing each,
      and nesting this inside it put a second `status` in that region. Each landmark says one thing
      (`e2e/terminal.spec.ts`), so this one has its own.

      The login comes from the specification reading, which carries the terminal's own `account_login`
      from the same `account_info()` call as the figures. Null when nothing answered.
    */}
    <ConfirmFromFill
      instrument={instrument}
      login={reading.state === 'present' ? reading.spec.account_login : null}
      onConfirmed={onConfirmed}
    />
    </>
  )
}

function FieldTable({ fields }: { fields: readonly SpecField[] }) {
  const spec = useSpecWords()

  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{spec.columns.field}</th>
            <th scope="col" className={styles.figure}>{spec.columns.broker}</th>
            <th scope="col" className={styles.figure}>{spec.columns.journal}</th>
          </tr>
        </thead>
        <tbody>
          {fields.map((field) => (
            <tr key={field.field} data-field={field.field} data-equal={String(field.equal)}>
              <td>{spec.fields[field.field]}</td>
              <td className={styles.figure}><bdi dir="ltr">{String(field.broker)}</bdi></td>
              <td className={styles.figure}><bdi dir="ltr">{String(field.journal)}</bdi></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * The two sentences that stand between a disagreement and a silent rewrite of his own history.
 *
 * `affected` is counted from the journal on every read, never quoted from memory: it was 11 on
 * 2026-09-21, 12 before an account was deleted on 2026-10-06, and 10 after.
 */
function Blocked({ affected }: { affected: number }) {
  const spec = useSpecWords()

  return (
    <>
      <p className={styles.error} role="alert">{spec.wouldChange(String(affected))}</p>
      <p className={styles.muted}>{spec.blocked}</p>
    </>
  )
}

/**
 * **A refusal here is an answer, not a thrown error** (D-272).
 *
 * This used to be `.then(onConfirmed).catch(show the message)`, which was right while the only way to
 * fail was an exception. Now the server can refuse because a real fill already proves the row, and that
 * refusal arrives as a 200-shaped *result* — so `.then(onConfirmed)` would have reported a write that
 * never happened. **TypeScript could not catch it**: `onConfirmed` takes no arguments, so handing it one
 * is legal. The union is read explicitly for that reason.
 */
function Confirm({ symbol, onConfirmed }: { symbol: string; onConfirmed: () => void }) {
  const spec = useSpecWords()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<ReactNode | null>(null)

  return (
    <>
      <p className={styles.muted}>{spec.agrees}</p>
      <Button
        variant="secondary"
        size="sm"
        disabled={saving}
        onClick={() => {
          setSaving(true)
          setFailed(null)
          confirmInstrumentFromMt5(symbol)
            .then((result) => {
              if (result.ok) onConfirmed()
              else if (result.refusal.reason === 'already-proved-by-a-fill') {
                setFailed(spec.refusedByFill(result.refusal.fill.ticket))
              } else if (result.refusal.reason === 'other') setFailed(result.refusal.error)
              else setFailed(spec.blocked)
            })
            .catch((cause: unknown) => { setFailed(cause instanceof Error ? cause.message : String(cause)) })
            .finally(() => { setSaving(false) })
        }}
      >
        {spec.confirm}
      </Button>
      {failed !== null && <p className={styles.error} role="alert">{failed}</p>}
    </>
  )
}

/**
 * A refusal names **which two values disagree**, because one he cannot act on is a dead end with a polite
 * tone (`FARSI_COPY_REVIEW.md` §22's rule). The switch is over this module's own union, not over a card
 * kind, so `no-kind-literals` has no quarrel with it.
 */
function refusalText(refusal: SpecRefusal, spec: SpecWords) {
  switch (refusal.reason) {
    case 'unknown-instrument':
      return spec.refusal.unknownInstrument(refusal.symbol)
    case 'profit-currency':
      return spec.refusal.profitCurrency(refusal.currencyProfit, refusal.accountCurrency)
    case 'asymmetric-tick-value':
      return spec.refusal.asymmetricTickValue
    case 'contract-size-disagrees':
      return spec.refusal.contractSizeDisagrees(String(refusal.fromTickValue), String(refusal.fromContractSize))
  }
}
