import { parseDecimalToScaled } from '../../../shared/price.ts'
import { bpText } from '../../../shared/live-guard/prop.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Field, PERCENT_STEP, StepperInput, type StepSpec } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { ACCOUNTS_WORDS } from './locale/index.ts'
import { SURVIVE_WORDS } from '../survive/locale/index.ts'

/**
 * **The account's rules** — the most one position may risk, the least R:R he takes (D-138), and the most a day may
 * lose (D-205).
 *
 * Both optional, and empty is a real answer: no rule, so no warning. That is why neither box is
 * `required` and neither falls back to a number — a threshold nobody set must not start warning on its
 * own (the absence banner in ARCHITECTURE.md §6).
 *
 * Text boxes, parsed to integers at two decimals, for CLAUDE.md rule 1's reason: `type="number"` hands
 * back a float. `1.00` becomes `100` basis points; `2.00` becomes `200` hundredths; `3.00` becomes `300`.
 */

export interface ThresholdTexts {
  riskPctMax: string
  rrMin: string
  dailyLossMax: string
}

/** Which boxes refused — not their sentences, which are the accounts locale's and follow the language (12b-3). */
export type ThresholdRefusals = Partial<Record<keyof ThresholdTexts, true>>

export type ThresholdParse =
  | { ok: true; risk_pct_max_bp: number | null; rr_min_hundredths: number | null; daily_loss_max_bp: number | null }
  | { ok: false; refused: ThresholdRefusals }

const TWO_DECIMALS = 100

/** 0.01 to 100.00 — the range both percentage columns CHECK — and an R:R above zero, with no most. */
const PERCENT = { min: 1, max: 10_000 } as const
const RR_LEAST = 1

/**
 * The step buttons (UX-3 item 2): a quarter at a time, within the same ranges `parseThresholds` refuses outside of. An
 * empty box starts from the figure its placeholder shows. The starting balance and the MetaTrader account have none,
 * on purpose: money has no natural step and a wheel on it is a hazard, and an account number is a name, not a quantity.
 */
const STEPS = {
  riskPctMax: { scale: TWO_DECIMALS, step: PERCENT_STEP, ...PERCENT, start: 100 },
  rrMin: { scale: TWO_DECIMALS, step: PERCENT_STEP, min: RR_LEAST, max: null, start: 200 },
  dailyLossMax: { scale: TWO_DECIMALS, step: PERCENT_STEP, ...PERCENT, start: 300 },
} as const satisfies Record<keyof ThresholdTexts, StepSpec>

/** Empty to null, text to an integer at two decimals, anything else to a refusal beside the box. */
export function parseThresholds(texts: ThresholdTexts): ThresholdParse {
  const riskPctMax = readTwoDecimals(texts.riskPctMax)
  const rrMin = readTwoDecimals(texts.rrMin)
  const dailyLossMax = readTwoDecimals(texts.dailyLossMax)
  const refused: ThresholdRefusals = {}

  if (!isPercentage(riskPctMax)) refused.riskPctMax = true
  if (!isPercentage(dailyLossMax)) refused.dailyLossMax = true
  if (rrMin === undefined || (rrMin !== null && rrMin < RR_LEAST)) {
    refused.rrMin = true
  }

  if (riskPctMax === undefined || rrMin === undefined || dailyLossMax === undefined || Object.keys(refused).length > 0) {
    return { ok: false, refused }
  }
  return { ok: true, risk_pct_max_bp: riskPctMax, rr_min_hundredths: rrMin, daily_loss_max_bp: dailyLossMax }
}

/** Empty, or a percentage from 0.01 to 100.00 — the range both percentage columns CHECK. */
function isPercentage(value: number | null | undefined): boolean {
  return value === null || (value !== undefined && value >= PERCENT.min && value <= PERCENT.max)
}

/** `null` for an empty box, `undefined` for one that is not a number at two decimals. */
function readTwoDecimals(text: string): number | null | undefined {
  if (text.trim() === '') return null
  try {
    return parseDecimalToScaled(text.trim(), TWO_DECIMALS, 'threshold')
  } catch {
    return undefined
  }
}

export function ThresholdFields({
  texts,
  onChange,
  refused,
  survivalBp = null,
}: {
  texts: ThresholdTexts
  onChange: (texts: ThresholdTexts) => void
  refused: ThresholdRefusals
  /** R32 (SURVIVE-1): a risk per trade typed above it is warned in place — the hint says so; nothing is refused. */
  survivalBp?: number | null
}) {
  const words = useWords(ACCOUNTS_WORDS).form
  const labels = useWords(COMMON_WORDS).step
  const survival = useWords(SURVIVE_WORDS).survival
  const typedRisk = readTwoDecimals(texts.riskPctMax)
  const aboveSurvival = survivalBp !== null && typeof typedRisk === 'number' && typedRisk > survivalBp

  return (
    <>
      <Field
        label={words.maxRisk}
        {...(aboveSurvival ? { note: survival.above(bpText(survivalBp)) } : { hint: words.maxRiskHint })}
        {...(refused.riskPctMax === true ? { error: words.maxRiskError } : {})}
      >
        {({ id, describedBy, invalid }) => (
          <StepperInput
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            inputMode="decimal"
            dir="ltr"
            value={texts.riskPctMax}
            placeholder="1.00"
            step={STEPS.riskPctMax}
            labels={labels}
            onStep={(text) => { onChange({ ...texts, riskPctMax: text }) }}
            onChange={(event) => { onChange({ ...texts, riskPctMax: event.target.value }) }}
          />
        )}
      </Field>

      <Field
        label={words.minRr}
        hint={words.minRrHint}
        {...(refused.rrMin === true ? { error: words.minRrError } : {})}
      >
        {({ id, describedBy, invalid }) => (
          <StepperInput
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            inputMode="decimal"
            dir="ltr"
            value={texts.rrMin}
            placeholder="2.00"
            step={STEPS.rrMin}
            labels={labels}
            onStep={(text) => { onChange({ ...texts, rrMin: text }) }}
            onChange={(event) => { onChange({ ...texts, rrMin: event.target.value }) }}
          />
        )}
      </Field>

      <Field
        label={words.dailyLoss}
        hint={words.dailyLossHint}
        {...(refused.dailyLossMax === true ? { error: words.dailyLossError } : {})}
      >
        {({ id, describedBy, invalid }) => (
          <StepperInput
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            inputMode="decimal"
            dir="ltr"
            value={texts.dailyLossMax}
            placeholder="3.00"
            step={STEPS.dailyLossMax}
            labels={labels}
            onStep={(text) => { onChange({ ...texts, dailyLossMax: text }) }}
            onChange={(event) => { onChange({ ...texts, dailyLossMax: event.target.value }) }}
          />
        )}
      </Field>
    </>
  )
}
