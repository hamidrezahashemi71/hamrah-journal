import { parseDecimalToScaled } from '../../../shared/price.ts'
import { Field, TextInput } from '../../design/index.ts'

/**
 * **The account's two rules** — the most one position may risk, and the least R:R he takes (D-138).
 *
 * Both optional, and empty is a real answer: no rule, so no warning. That is why neither box is
 * `required` and neither falls back to a number — a threshold nobody set must not start warning on its
 * own (the absence banner in ARCHITECTURE.md §6).
 *
 * Text boxes, parsed to integers at two decimals, for CLAUDE.md rule 1's reason: `type="number"` hands
 * back a float. `1.00` becomes `100` basis points; `2.00` becomes `200` hundredths.
 */

export interface ThresholdTexts {
  riskPctMax: string
  rrMin: string
}

export type ThresholdParse =
  | { ok: true; risk_pct_max_bp: number | null; rr_min_hundredths: number | null }
  | { ok: false; errors: Partial<Record<keyof ThresholdTexts, string>> }

const TWO_DECIMALS = 100

/** Empty to null, text to an integer at two decimals, anything else to a sentence beside the box. */
export function parseThresholds(texts: ThresholdTexts): ThresholdParse {
  const riskPctMax = readTwoDecimals(texts.riskPctMax)
  const rrMin = readTwoDecimals(texts.rrMin)
  const errors: Partial<Record<keyof ThresholdTexts, string>> = {}

  if (riskPctMax === undefined || (riskPctMax !== null && (riskPctMax < 1 || riskPctMax > 10_000))) {
    errors.riskPctMax = 'Enter a percentage from 0.01 to 100.00, like 1.00 — or leave it empty for no warning.'
  }
  if (rrMin === undefined || (rrMin !== null && rrMin < 1)) {
    errors.rrMin = 'Enter an R:R above zero, like 2.00 — or leave it empty for no warning.'
  }

  if (riskPctMax === undefined || rrMin === undefined || Object.keys(errors).length > 0) return { ok: false, errors }
  return { ok: true, risk_pct_max_bp: riskPctMax, rr_min_hundredths: rrMin }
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
  errors,
}: {
  texts: ThresholdTexts
  onChange: (texts: ThresholdTexts) => void
  errors: Partial<Record<keyof ThresholdTexts, string>>
}) {
  return (
    <>
      <Field
        label="Max risk per trade (%)"
        hint="A plan above this is flagged. Empty for no warning."
        {...(errors.riskPctMax !== undefined ? { error: errors.riskPctMax } : {})}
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
        label="Minimum R:R"
        hint="A plan below this is flagged. Empty for no warning."
        {...(errors.rrMin !== undefined ? { error: errors.rrMin } : {})}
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
    </>
  )
}
