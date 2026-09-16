import { parseDecimalToScaled } from '../../../shared/price.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Field, TextInput } from '../../design/index.ts'
import { ACCOUNTS_WORDS } from './locale/index.ts'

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

/** Empty to null, text to an integer at two decimals, anything else to a refusal beside the box. */
export function parseThresholds(texts: ThresholdTexts): ThresholdParse {
  const riskPctMax = readTwoDecimals(texts.riskPctMax)
  const rrMin = readTwoDecimals(texts.rrMin)
  const dailyLossMax = readTwoDecimals(texts.dailyLossMax)
  const refused: ThresholdRefusals = {}

  if (!isPercentage(riskPctMax)) refused.riskPctMax = true
  if (!isPercentage(dailyLossMax)) refused.dailyLossMax = true
  if (rrMin === undefined || (rrMin !== null && rrMin < 1)) {
    refused.rrMin = true
  }

  if (riskPctMax === undefined || rrMin === undefined || dailyLossMax === undefined || Object.keys(refused).length > 0) {
    return { ok: false, refused }
  }
  return { ok: true, risk_pct_max_bp: riskPctMax, rr_min_hundredths: rrMin, daily_loss_max_bp: dailyLossMax }
}

/** Empty, or a percentage from 0.01 to 100.00 — the range both percentage columns CHECK. */
function isPercentage(value: number | null | undefined): boolean {
  return value === null || (value !== undefined && value >= 1 && value <= 10_000)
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
}: {
  texts: ThresholdTexts
  onChange: (texts: ThresholdTexts) => void
  refused: ThresholdRefusals
}) {
  const words = useWords(ACCOUNTS_WORDS).form

  return (
    <>
      <Field
        label={words.maxRisk}
        hint={words.maxRiskHint}
        {...(refused.riskPctMax === true ? { error: words.maxRiskError } : {})}
      >
        {({ id, describedBy, invalid }) => (
          <TextInput
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            inputMode="decimal"
            dir="ltr"
            value={texts.riskPctMax}
            placeholder="1.00"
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
          <TextInput
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            inputMode="decimal"
            dir="ltr"
            value={texts.rrMin}
            placeholder="2.00"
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
          <TextInput
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            inputMode="decimal"
            dir="ltr"
            value={texts.dailyLossMax}
            placeholder="3.00"
            onChange={(event) => { onChange({ ...texts, dailyLossMax: event.target.value }) }}
          />
        )}
      </Field>
    </>
  )
}
