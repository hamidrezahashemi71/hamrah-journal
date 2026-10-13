import { useId, useState } from 'react'

import { definitionFor } from '../../../shared/instrument-definition.ts'
import { formatMinorForInput } from '../../../shared/money.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Dialog } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { MoneyField } from '../cards/CardFields.tsx'
import type { CardSeed } from '../cards/kinds/types.ts'
import { RISK_WORDS } from '../cards/risk/locale/index.ts'
import { CALCULATOR_WORDS } from './locale/index.ts'
import { planSeedOf } from './planSeed.ts'
import { QuoteLine } from './QuoteLine.tsx'
import { PositionFields, type PositionFieldsSource } from '../cards/risk/PositionFields.tsx'
import { RiskGroup, RiskMoneyField, RiskPair, RiskPercentField, VolumeField } from '../cards/risk/RiskFields.tsx'
import { BreakEvenFigure, RiskReadout } from '../cards/risk/RiskReadout.tsx'
import { checksOf, RiskPlanNote, RrPlanNote } from '../cards/risk/PositionNotes.tsx'
import type { Thresholds } from '../../../shared/position-checks.ts'
import { parseRiskMoneyMinor } from '../cards/risk/format.ts'
import { useRiskDraft } from '../cards/risk/useRiskDraft.ts'
import { soleSymbol } from '../cards/risk/symbol.ts'
import styles from './ScratchCalculator.module.css'

/** Whether it is open — and the sidebar's press that opens it (D-367). */
export { useCalculatorOpen } from './calculatorRequests.ts'

/**
 * **"What size should I take?" — answered, and nothing saved.** `PHASE2_PLAN_CARD_SPEC.md` Part 4 §18.
 *
 * ## The same component, a second parent
 *
 * The boxes, the recomputation and the read-out are the ones `PlanForm` uses — `PositionFields`, the
 * risk fields, `useRiskDraft`, `RiskReadout` — listed by a different parent. There is no `mode` prop
 * and no branch anywhere below: the differences are all things this file supplies rather than things
 * the components ask about (§18's table).
 *
 * | | on a `#plan` card | here |
 * |---|---|---|
 * | Account size | the derived balance, frozen on save | **typed** — what-ifs are the point |
 * | Saving | the card's save | none; closing discards |
 *
 * The one thing that had to move to make that true was `PositionFields`' prop type, which asked for a
 * whole card form it never read (see `PositionFieldsSource`).
 *
 * No draft either: a draft protects work, and nothing here is work — it is a question, and closing
 * the dialog is how he says he has his answer.
 *
 * ## The one way out that leads to a card (PLAN-1)
 *
 * "Create #plan from this calculation" hands the page the calculation as a new plan's starting values
 * (`planSeedOf`) and nothing more. **This component still writes nothing and makes no request**: the page opens the
 * ordinary plan form over it, and the save is that form's. The calculator stays open behind it, so a second
 * scenario can be worked out and saved in the same sitting.
 */
interface ScratchCalculatorProps {
  /** The account the page is on: whose terminal a quote would be read from. Absent: no quote is asked for. */
  accountId?: string
  instruments: readonly Instrument[]
  /** The account's derived balance, as a starting account size. `null` leaves the box empty. */
  balanceMinor: number | null
  currency: string
  /** The account's rules — a what-if is still advice before the fact, so it gets the plan's notes (D-140). */
  thresholds: Thresholds
  /** Open a new plan with this calculation in its boxes. Absent: no button. */
  onPlan?: ((seed: CardSeed) => void) | undefined
  /** A plan was saved from this calculator since it opened: say so, and that another may follow. */
  planSaved?: boolean
  onClose: () => void
}

/** Hoisted: nothing here is ever refused, so there are never field errors to place. */
const NO_ERRORS: Record<string, string> = {}

export function ScratchCalculator({ accountId, instruments, balanceMinor, currency, thresholds, onPlan, planSaved = false, onClose }: ScratchCalculatorProps) {
  // The boxes and hints a plan card also has are the risk form's words; only the calculator's own are its own.
  const words = useWords(CALCULATOR_WORDS)
  const riskWords = useWords(RISK_WORDS)
  const common = useWords(COMMON_WORDS)

  /**
   * `undefined` until he picks, so the single instrument is offered — **only when it is the only one**
   * (`soleSymbol`, D-273, D-305); with two the box starts empty and the prices wait. `null` once he picks
   * "—", which is then what the box shows rather than snapping back to the default he just moved away from.
   */
  const [chosen, setChosen] = useState<string | null | undefined>(undefined)
  const symbol = chosen === undefined ? soleSymbol(instruments) : chosen
  const instrument = definitionFor(instruments, symbol)

  const [accountText, setAccountText] = useState(() =>
    balanceMinor === null ? '' : formatMinorForInput(balanceMinor),
  )
  const accountMinor = accountOf(accountText)

  const risk = useRiskDraft({ instrument, balanceMinor: accountMinor, card: undefined })
  const checks = checksOf({ instrument, draft: risk.draft, derived: risk.derived, balanceMinor: accountMinor }, thresholds)
  // What a plan would open with — null until there is a symbol, an entry, a stop on its losing side, and a size.
  const seed = planSeedOf({ symbol, draft: risk.draft, derived: risk.derived })
  const needsId = useId()

  const position: PositionFieldsSource = {
    instruments,
    instrument,
    symbol,
    setSymbol: (next) => {
      // Same reason as on a card: one integer is a different price at a different scale.
      // From no symbol at all there is no price to reinterpret, so the risk he typed stays (D-305).
      if (next !== symbol && symbol !== null) risk.reset()
      setChosen(next)
    },
    // A question always has a position — there is nothing else to ask — so the defaults are shown.
    // D-120's blank state is about a record disagreeing with its screen, and nothing here is recorded.
    direction: risk.draft.direction,
    draft: risk.draft,
    texts: risk.texts,
    setText: risk.setText,
    setDirection: risk.setDirection,
  }

  return (
    <Dialog
      open
      title={words.title}
      // Nothing to lose, so a click beside it may close it — unlike the card form (D-033's `explicit`).
      onClose={onClose}
      footer={
        <>
          {onPlan !== undefined && (
            <Button variant="primary" disabled={seed === null} data-calculator="to-plan" {...(seed === null ? { 'aria-describedby': needsId } : {})} onClick={() => { if (seed !== null) onPlan(seed) }}>
              {words.toPlan}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            {common.close}
          </Button>
        </>
      }
    >
      <p className={styles.note}>{words.note}</p>

      <PositionFields position={position} errors={NO_ERRORS} />
      {/* MetaTrader's own Bid and Ask beside the entry he typed — while fresh, and never part of the plan (PLAN-1). */}
      <QuoteLine accountId={accountId} symbol={instrument === null ? null : symbol} direction={risk.draft.direction} entryScaled={risk.draft.entryScaled} />

      {instruments.length > 0 && (
        <RiskGroup legend={riskWords.groups.plan}>
          {/*
            **The account size sits beside Risk %, not beside Symbol** (11d, A5). It is not a property of
            the position — it is the denominator that gives `1.00%` its meaning, so it lives with the
            number it divides. Two pairs rather than four across: the dialog is 32rem, and four labels
            with their hints in a quarter of that each would wrap into noise.
          */}
          <RiskPair>
            <MoneyField
              label={words.accountSize}
              value={accountText}
              onChange={(text) => {
                setAccountText(text)
                risk.rebase(accountOf(text))
              }}
              {...(accountText.trim() !== '' && accountMinor === null
                ? { error: words.accountSizeError }
                : {})}
            />
            <RiskPercentField
              value={risk.texts.riskPct}
              onChange={(text) => { risk.setText('riskPct', text) }}
              hint={words.ofAccount}
            />
          </RiskPair>
          <RiskPair>
            <RiskMoneyField
              value={risk.texts.riskMoney}
              onChange={(text) => { risk.setText('riskMoney', text) }}
              onBlur={risk.settleRiskMoney}
              hint={riskWords.hints.inMoney}
            />
            <VolumeField
              label={riskWords.fields.volumeLots}
              value={risk.texts.volume}
              onChange={(text) => { risk.setText('volume', text) }}
              hint={riskWords.hints.computed}
            />
          </RiskPair>
          <RiskReadout
            derived={risk.derived}
            lots={risk.draft.volumeLotsHundredths}
            currency={currency}
            riskNote={<RiskPlanNote checks={checks} />}
            rrNote={<RrPlanNote checks={checks} priceScale={instrument?.price_scale ?? null} />}
            breakEven={<BreakEvenFigure derived={risk.derived} />}
          />
        </RiskGroup>
      )}
      {/* One line, and only one of the two: a plan saved from here outranks what the next one still needs. */}
      {onPlan !== undefined && planSaved && <p className={styles.status} role="status" data-calculator="plan-saved">{words.planSaved}</p>}
      {onPlan !== undefined && !planSaved && seed === null && <p className={styles.status} id={needsId}>{words.toPlanNeeds}</p>}
    </Dialog>
  )
}

/**
 * The account size he typed, or `null` when there is no usable one — empty, unreadable, or zero.
 *
 * Zero is refused here where a card's derived balance keeps it (D-102): a *typed* account of zero is
 * a slip of the keyboard, and a percentage of it is not a size — it would only produce "even the
 * smallest lot risks more than that", a sentence about the stop in answer to a typo.
 */
function accountOf(text: string): number | null {
  const minor = parseRiskMoneyMinor(text)
  return minor !== null && minor > 0 ? minor : null
}
