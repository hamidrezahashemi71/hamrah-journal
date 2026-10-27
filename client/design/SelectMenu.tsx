import * as Select from '@radix-ui/react-select'
import type { ReactNode } from 'react'

import styles from './SelectMenu.module.css'

/**
 * **A styled dropdown, on `@radix-ui/react-select`** (13b-2, PHASE3 spec §12; D-149, D-182, D-189).
 *
 * A native `<select>` cannot be styled — its list is drawn by the operating system — so Symbol and
 * Direction were the last two places the card form looked like a form on a web page rather than an
 * application. That is the whole of why this exists; the behaviour it replaces was already correct.
 *
 * **`Field`'s native `Select` stays, and still has two callers** — Timeframe and account type (D-182).
 * This is not "the select component" and must not become it: adopting a primitive everywhere it would
 * fit is how a dependency stops paying for itself. Two boxes asked for this, and two boxes have it.
 *
 * ## What is a prop here, and what deliberately is not
 *
 * There is **no `clearable` flag**. Symbol offers a selectable `—` because choosing it takes the
 * position off the card (D-114); Direction does not, because an unset direction is a state you arrive
 * in and never a state you choose (D-120). That difference is expressed by *which items the parent
 * passes*, exactly as `PositionFields` expresses the plan/trade difference by which fields it renders
 * — never by a flag inside the shared component (CLAUDE.md rule 12, `composition-patterns`).
 *
 * ## Three things verified in 2.3.7's own source rather than assumed (D-149 asked for each)
 *
 * - **`Select.Item` may hold an empty value — and it must not be used for one here.** 2.3.7 throws no
 *   error on one, so the first cut gave Symbol's `—` `value=""`. A probe found what that costs: after a
 *   draft restore, Radix fires `onValueChange("")` on a control that already holds `XAUUSD`. Symbol read
 *   that as *"he chose `—`"*, called `setSymbol(null)`, and `risk.reset()` wiped every price and the
 *   volume that had just been restored. See `NO_VALUE` below.
 * - **`shouldShowPlaceholder(value)` is `value === '' || value === undefined`.** An unset Direction
 *   showing nothing is therefore Radix's own behaviour for `value=""`, which is D-120 — and is asserted
 *   against this control in `e2e/select-menu.spec.ts`, not taken on trust.
 * - **`Select.Portal` is optional**, and this deliberately does not use it. Portal defaults to
 *   `document.body`, which sits *below* a modal `<dialog>`'s top layer — the menu would open invisibly,
 *   behind the form it belongs to. Rendered in place, it is inside the dialog and so inside the top layer.
 *
 * Direction comes from the `DirectionProvider` in `main.tsx` (`useDirection(dir)` internally), the same
 * one Radix Tabs reads, so the menu opens on the correct side in Farsi without being told twice.
 */

/**
 * **The value a "clear this" item carries — never `''`** (13b-2).
 *
 * `''` already means something to Radix: `shouldShowPlaceholder('')` is true, so it is *"nothing is
 * selected"*. Giving the `—` item that same value asked one value to mean two things — the control's
 * empty state, and a choice the person actively made — and the two are not the same fact. Symbol's `—`
 * means *"this card has no position"* (D-114), which is a decision; the placeholder means he has not
 * said. That is D-101's shape exactly: absence wearing a value the program accepts.
 *
 * It was not a theoretical objection. Radix reports `''` on its own after a draft restore, and while the
 * two meanings shared a value there was no way to tell that report from a real clear — so it wiped the
 * restored form. With a sentinel, `''` is only ever Radix's own, and the guard below drops it.
 */
export const NO_VALUE = '__none'

export interface SelectMenuItem {
  /** The value the row records. `''` is a real choice: "no position on this card" (D-114). */
  readonly value: string
  /** What the person reads. `—` for an empty value; a symbol or a translated word otherwise. */
  readonly label: string
}

interface SelectMenuProps {
  id: string
  describedBy: string | undefined
  invalid: boolean
  /** `null` and `''` mean the same thing to the control: show the placeholder, select nothing. */
  value: string | null
  onChange: (value: string) => void
  items: readonly SelectMenuItem[]
  /** Shown when nothing is selected. An em dash — punctuation, so it is not a translatable string. */
  placeholder?: ReactNode
  /** Open with the caret here — the send dialog's «اصلاح» on a plan with no symbol or side (PLAN-2 item 2). */
  autoFocus?: boolean
}

export function SelectMenu({
  id,
  describedBy,
  invalid,
  value,
  onChange,
  items,
  placeholder = '—',
  autoFocus = false,
}: SelectMenuProps) {
  /**
   * **What Radix is given and what the DOM reports are one expression, read twice** — found by D-120's
   * own red run (13b-2).
   *
   * The mutation that proved that test — falling back to `items[0]` — displayed `Long` on an untouched
   * Direction while `data-value` still read `""`, because the attribute was computed separately from the
   * value handed to `Select.Root`. The visible-text assertion caught it; the `data-value` assertion did
   * not, and `data-value` is what `readForm` compares the screen against the row with.
   *
   * That is the display-vs-record class exactly, one level down: a box showing something the record of
   * it denies, and a guard that would have gone **quiet instead of red** (D-149's stated fear). A second
   * expression is a second source of truth (D-003). One const, used in both places, cannot drift.
   */
  const selected = value ?? ''

  return (
    <Select.Root
      value={selected}
      /**
       * **Only a value that is actually on offer is a choice** — parsed, not trusted, the same move
       * `DirectionField` already made against its schema and rows make against theirs (D-019).
       *
       * Radix does not only report what a person picked: after a draft restore it fires `""` at a control
       * already holding `XAUUSD`. Anything not among `items` is therefore not a choice and is dropped —
       * which costs nothing when the report is genuine, and is the difference between a restored form and
       * a wiped one when it is not.
       */
      onValueChange={(next) => {
        if (!items.some((item) => item.value === next)) return
        onChange(next)
      }}
    >
      <Select.Trigger
        id={id}
        autoFocus={autoFocus}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        /**
         * **The value, readable from the DOM without opening the menu.**
         *
         * A native select carried its value on `.value`, and `e2e/form-cases.ts`' `readForm` read it
         * there to compare the screen against the row. A Radix trigger shows the *label* — `Short`,
         * or `فروش` under Farsi — while the row stores `SHORT`, so reading its text would compare a
         * word against a value and fail, or worse, pass in English and fail only in Farsi.
         *
         * So the value travels as an attribute, and the display-vs-record comparison stays in record
         * space where `screen-vs-row.ts` built it (11d, D-123).
         */
        data-value={selected}
        className={`${styles.trigger} ${invalid ? styles.invalid : ''}`}
      >
        {/* Placeholder rather than a blank: the slot reads as empty on purpose, as `—` does everywhere
            else in this app. D-120 is that this is what an untouched Direction shows. */}
        <Select.Value placeholder={placeholder} />
        {/* Decorative: the control already announces itself as a combobox, so the glyph would only
            add noise to what is read out. Hidden from the tree, kept for the eye. */}
        <Select.Icon aria-hidden className={styles.icon}>
          ▾
        </Select.Icon>
      </Select.Trigger>

      {/*
        * No `Select.Portal` — see the note above. `position="popper"` rather than the default
        * `item-aligned`: item-aligned tries to place the chosen item over the trigger, which inside a
        * 600px column and a 32rem dialog pushes the list off the form. Popper is the plain "below the
        * trigger" behaviour, and it exposes the trigger's width so the menu matches the box it came from.
        */}
      <Select.Content position="popper" sideOffset={4} className={styles.content}>
        <Select.Viewport className={styles.viewport}>
          {items.map((item) => (
            <Select.Item key={item.value} value={item.value} data-value={item.value} className={styles.item}>
              <Select.ItemText>{item.label}</Select.ItemText>
            </Select.Item>
          ))}
        </Select.Viewport>
      </Select.Content>
    </Select.Root>
  )
}
