import type { ReactNode } from 'react'

import { decimalsFor } from '../../../../shared/price.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import { DirectionSchema } from '../../../../shared/schemas/primitives.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Field, NO_VALUE, SelectMenu, TextInput } from '../../../design/index.ts'
import { tooPreciseSaid } from './livePrecision.ts'
import { RISK_WORDS } from './locale/index.ts'
import type { Direction } from './types.ts'
import styles from './Risk.module.css'

/**
 * The boxes a position is typed into. **`PHASE2_PLAN_CARD_SPEC.md` Part 4 §18 and Part 5 §21.**
 *
 * ## The seam, which is the whole point of this file
 *
 * > The risk fields are a self-contained component that receives values and emits changes. Whether
 * > those values are persisted is the parent's business, not the component's.
 *
 * Part 5 adds that the two cards run the calculation in **opposite directions** — a plan is three prices
 * and a percentage that produce a size; a trade is four facts that produce the risk actually run — and
 * §21 says the difference is **which fields the parent renders as inputs**, never a `readOnlyFields`
 * set, an `isPlan` flag or any equivalent inside the component.
 *
 * So there is no `mode` prop here, and nothing to add one to: every export below is a single box or a
 * single row of them, and `PlanForm`, `TradeForm` and the scratch calculator each list the ones they want.
 * The one thing that would break this is a component here that renders *the whole form*. There
 * deliberately is not one.
 */

interface NumberFieldProps {
  label: string
  value: string
  onChange: (text: string) => void
  /** Leaving the box — for the one box whose text settles when the caret goes (`RiskMoneyField`). */
  onBlur?: () => void
  hint?: string
  error?: string
  autoFocus?: boolean
}

/**
 * A price, as text. **Never `type="number"`** — it hands back a float, and a float on the path a
 * price takes into the app is exactly what CLAUDE.md rule 1 forbids. `MoneyField` made the same
 * choice for the same reason.
 *
 * The hint states the instrument's precision, which is the one thing a person cannot guess and the
 * one the parser will refuse him for: gold is two decimals, a five-decimal pair is five. A figure finer than that is said
 * under the box as he types or pastes it, in the save's own words (`tooPreciseSaid`, D-1212).
 *
 * **`priceScale: null` is the inert box** (D-305): no symbol is chosen, so there is no precision to
 * show and nothing to parse against. The box is disabled rather than accepting digits it cannot give a
 * meaning to, and `inertNote` names the line that says why (`PickSymbolFirst`).
 */
export function PriceField({ label, value, onChange, priceScale, inertNote, error, autoFocus = false }: NumberFieldProps & { priceScale: number | null; inertNote?: string }) {
  const live = tooPreciseSaid(value, priceScale, useWords(RISK_WORDS).refuse)
  const said = error ?? live
  return (
    <NumberBox
      label={label}
      value={value}
      onChange={onChange}
      placeholder={priceScale === null ? '' : placeholderFor(priceScale)}
      autoFocus={autoFocus}
      {...(priceScale === null ? { inert: { noteId: inertNote } } : {})}
      {...(said !== undefined ? { error: said } : {})}
    />
  )
}

/** Lots, in the hundredths the column stores: `0.04` is `4`. */
export function VolumeField({ label, value, onChange, hint, error, autoFocus = false }: Omit<NumberFieldProps, 'label'> & { label?: string }) {
  const words = useWords(RISK_WORDS).fields
  return (
    <NumberBox
      label={label ?? words.volume}
      value={value}
      onChange={onChange}
      autoFocus={autoFocus}
      placeholder="0.00"
      {...(hint !== undefined ? { hint } : {})}
      {...(error !== undefined ? { error } : {})}
    />
  )
}

/** The risk he is asking for, as a percentage of the balance. `1.00` is one percent. */
export function RiskPercentField({ value, onChange, hint, error, autoFocus = false }: Omit<NumberFieldProps, 'label'>) {
  const words = useWords(RISK_WORDS).fields
  return (
    <NumberBox
      label={words.riskPct}
      value={value}
      onChange={onChange}
      autoFocus={autoFocus}
      placeholder="1.00"
      {...(hint !== undefined ? { hint } : {})}
      {...(error !== undefined ? { error } : {})}
    />
  )
}

/**
 * The same risk, in money. §11: both are always shown, and the mode records which one he typed, so
 * reopening the card shows it the way it was entered.
 *
 * Labelled "Risk amount" rather than "Risk", so the two boxes cannot be mistaken for each other by eye or
 * read out identically. **It holds the request, never the realised risk** (11d, A4), and on `onBlur` it
 * settles to the amount the card can record — a whole basis point of the balance (`settleMoneyRequest`).
 */
export function RiskMoneyField({ value, onChange, onBlur, hint, error }: Omit<NumberFieldProps, 'label'>) {
  const words = useWords(RISK_WORDS).fields
  return (
    <NumberBox
      label={words.riskAmount}
      value={value}
      onChange={onChange}
      placeholder="0.00"
      {...(onBlur !== undefined ? { onBlur } : {})}
      {...(hint !== undefined ? { hint } : {})}
      {...(error !== undefined ? { error } : {})}
    />
  )
}

function NumberBox({
  label,
  value,
  onChange,
  onBlur,
  placeholder,
  hint,
  error,
  autoFocus = false,
  inert,
}: NumberFieldProps & { placeholder: string; inert?: { noteId: string | undefined } }) {
  return (
    <Field
      label={label}
      {...(hint !== undefined ? { hint } : {})}
      {...(error !== undefined ? { error } : {})}
    >
      {({ id, describedBy, invalid }) => (
        <TextInput
          id={id}
          aria-describedby={[describedBy, inert?.noteId].filter((part) => part !== undefined).join(' ') || undefined}
          invalid={invalid}
          disabled={inert !== undefined}
          // `decimal` rather than `numeric`: the separator has to be reachable, and this is the
          // hint that gets it there without turning the control into a number input.
          inputMode="decimal" dir="ltr"
          value={value}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onChange={(event) => { onChange(event.target.value) }}
          {...(onBlur !== undefined ? { onBlur: () => { onBlur() } } : {})}
        />
      )}
    </Field>
  )
}

/** `0.00` for gold, `0.00000` for a five-decimal pair — the format the parser will accept. */
function placeholderFor(priceScale: number): string {
  const decimals = decimalsFor(priceScale)
  return decimals === 0 ? '0' : `0.${'0'.repeat(decimals)}`
}

/**
 * Which side of the market. The stop is on the losing side of this by definition, and choosing it
 * changes nothing else on the form (D-082) — a stop left on the wrong side is refused at the
 * schema, where he can read why.
 *
 * **`null` is a real value: no direction has been said** (D-120, 11d). A card with no position shows
 * `—`, because a toggle sitting on `Long` for a plan that is only words is the app asserting something
 * the trader never said — and saving nothing, so the screen and the row disagreed. The `—` is
 * `disabled`: it is what an unset card shows, never something to choose. Taking a position back off a
 * card is the Symbol box's `—` (D-114), which also empties the prices; two ways to do it would be one
 * too many.
 */
export function DirectionField({ value, onChange, error, autoFocus = false }: {
  value: Direction | null
  onChange: (direction: Direction) => void
  error?: string
  /** Open with the caret here — the send dialog's «اصلاح» (PLAN-2 item 2). */
  autoFocus?: boolean
}) {
  const words = useWords(RISK_WORDS).fields
  return (
    <Field label={words.direction} {...(error !== undefined ? { error } : {})}>
      {({ id, describedBy, invalid }) => (
        <SelectMenu
          id={id}
          describedBy={describedBy}
          invalid={invalid}
          autoFocus={autoFocus}
          // Null shows the placeholder and selects nothing — Radix's own behaviour for `''`, which is
          // D-120. There is no `—` *item* here: an unset direction is arrived in, never chosen.
          value={value}
          onChange={(next) => {
            // Parsed rather than cast, so only the two the schema declares can get through.
            const parsed = DirectionSchema.safeParse(next)
            if (parsed.success) onChange(parsed.data)
          }}
          items={DirectionSchema.options.map((option) => ({
            value: option,
            label: option === 'LONG' ? words.long : words.short,
          }))}
        />
      )}
    </Field>
  )
}

/**
 * The instrument, from the table rather than from a list written here — so a second symbol is a
 * row in `instruments`, not a code change (§4: "a small table, not an engine").
 *
 * The empty option is real: a card with no position on it has no symbol either, and a plan that is
 * still only words must be savable.
 */
export function SymbolField({ value, onChange, instruments, error, autoFocus = false }: {
  value: string | null
  onChange: (symbol: string | null) => void
  instruments: readonly Instrument[]
  error?: string
  /** Open with the caret here — the send dialog's «اصلاح» (PLAN-2 item 2). */
  autoFocus?: boolean
}) {
  const words = useWords(RISK_WORDS).fields
  return (
    <Field label={words.symbol} {...(error !== undefined ? { error } : {})}>
      {({ id, describedBy, invalid }) => (
        <SelectMenu
          id={id}
          describedBy={describedBy}
          invalid={invalid}
          value={value}
          autoFocus={autoFocus}
          onChange={(next) => { onChange(next === NO_VALUE ? null : next) }}
          /**
           * Choosing `—` takes the position off the card (D-114), so it is a real, selectable item — and
           * it carries `NO_VALUE`, never `''`. `''` is Radix's own "nothing is selected", which it reports
           * spuriously after a draft restore; sharing that value made a restore look like a clear and
           * wiped the form. See `SelectMenu`.
           */
          items={[
            { value: NO_VALUE, label: '—' },
            ...instruments.map((instrument) => ({ value: instrument.symbol, label: instrument.symbol })),
          ]}
        />
      )}
    </Field>
  )
}

/** Three boxes across, one per column, stacking on a narrow window. */
export function RiskRow({ children }: { children: ReactNode }) {
  return <div className={styles.row}>{children}</div>
}

/** Two boxes across — what the risk row wants when only two of the three are inputs. */
export function RiskPair({ children }: { children: ReactNode }) {
  return <div className={styles.pair}>{children}</div>
}

/**
 * A named group of boxes. A real `fieldset`/`legend`, so the grouping is announced rather than
 * merely drawn — the prices belong together and the risk boxes belong together, and on a form this
 * dense that is the difference between scannable and a wall.
 */
export function RiskGroup({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className={styles.group}>
      <legend className={styles.legend}>{legend}</legend>
      {children}
    </fieldset>
  )
}
