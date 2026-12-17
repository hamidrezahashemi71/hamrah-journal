import type { ReactNode } from 'react'

import { bpText } from '../../../../shared/live-guard/prop.ts'
import { formatScaled } from '../../../../shared/price.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Field, InfoHint, PERCENT_STEP, StepperInput, type StepSpec } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import settings from '../Settings.module.css'
import { SYMBOL_RISK_WORDS } from './locale/index.ts'
import { rowVerdict, type FrameBox, type FrameTexts, type SymbolRow } from './symbolRiskRows.ts'
import styles from './SymbolRiskBlock.module.css'

/** A quarter at a time, within 0.01–100.00 (the column's CHECK); a press on an empty box starts at 1.00, like the account's. */
const STEP: StepSpec = { scale: 100, step: PERCENT_STEP, min: 1, max: 10_000, start: 100 }

/**
 * **«ریسک هر نماد»'s rows, drawn** (RISK-FRAME-1, D-1207) — the block's title on its border with the technical why behind an
 * (i), then one group per symbol: its name left to right, its two boxes. The risk box's placeholder is the account's own
 * limit — what applies while it is empty; the cap's is «—». A risk above the account's limit carries one caution line (the
 * account's applies); one above the symbol's own cap is the box's error. With no row, `children` — the root-cause line.
 */
export function SymbolRiskRows({ rows, accountBp, onType, children }: {
  readonly rows: readonly SymbolRow[]
  readonly accountBp: number | null
  readonly onType: (symbol: string, texts: FrameTexts) => void
  readonly children: ReactNode
}) {
  const words = useWords(SYMBOL_RISK_WORDS)
  const step = useWords(COMMON_WORDS).step

  const box = (row: SymbolRow, name: FrameBox, label: string, placeholder: string, said: { error?: string; note?: ReactNode }): ReactNode => (
    <Field label={label} {...said}>
      {({ id, describedBy, invalid }) => (
        <StepperInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" inputMode="decimal" value={row.texts[name]} placeholder={placeholder}
          step={STEP} labels={step} data-symbol-risk={name}
          onStep={(text) => { onType(row.symbol, { ...row.texts, [name]: text }) }}
          onChange={(event) => { onType(row.symbol, { ...row.texts, [name]: event.target.value }) }} />
      )}
    </Field>
  )

  return (
    <fieldset className={`${settings.section} ${settings.form} ${styles.group}`} data-symbol-risk-block>
      <legend className={`${settings.legend} ${settings.legendHint}`}>{words.title}<InfoHint text={words.hint} /></legend>
      {rows.length === 0 ? children : rows.map((row) => {
        const verdict = rowVerdict(row.texts, accountBp)
        const riskSaid = verdict.refused.perTrade === true ? { error: words.invalid }
          : verdict.aboveCap ? { error: words.aboveCap }
          : verdict.aboveAccount && accountBp !== null ? { note: words.aboveAccount(`${bpText(accountBp)} %`) }
          : {}
        return (
          <div key={row.symbol} className={styles.row} role="group" aria-label={row.symbol} data-symbol-risk-row={row.symbol}>
            <bdi dir="ltr" className={styles.symbol}>{row.symbol}</bdi>
            <div className={styles.boxes}>
              {box(row, 'perTrade', words.perTrade, accountBp === null ? '' : formatScaled(accountBp, 100), riskSaid)}
              {box(row, 'dayCap', words.dayCap, '—', verdict.refused.dayCap === true ? { error: words.invalid } : {})}
            </div>
          </div>
        )
      })}
    </fieldset>
  )
}
