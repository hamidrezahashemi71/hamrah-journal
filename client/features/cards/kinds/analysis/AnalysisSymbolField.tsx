import { analysisSymbolOf } from '../../../../../shared/analysis-symbol.ts'
import type { Card } from '../../../../../shared/schemas/card.ts'
import type { Instrument } from '../../../../../shared/schemas/instrument.ts'
import { useWords } from '../../../../app/locale/useWords.ts'
import { Field, NO_VALUE, SelectMenu } from '../../../../design/index.ts'
import { RISK_WORDS } from '../../risk/locale/index.ts'

/**
 * **The symbol an #analysis reads — filled, never asked** (BRK-1, the owner's ruling, D-871): a new one opens with the
 * day's one symbol among its #plan and #trade cards (the shared rule, `analysisSymbolOf`; an answer of Claude's is
 * filled on the server), else «—», which is "not known" — and it is his to change (S1: typing is an override). The plan
 * form's own word and choices; a symbol the account does not define, which Claude may have named, stays a choice. While
 * his own scenario is open the form shows its box instead — a scenario names its symbol, as an answer does.
 */
export function prefilledAnalysisSymbol(day: string, dayCards: readonly Pick<Card, 'day' | 'symbol'>[]): string | null {
  return analysisSymbolOf(null, dayCards.filter((card) => card.day === day).map((card) => card.symbol))
}

export function AnalysisSymbolField({ value, onChange, instruments }: {
  value: string | null
  onChange: (symbol: string | null) => void
  instruments: readonly Instrument[]
}) {
  const words = useWords(RISK_WORDS).fields
  const symbols = instruments.map((instrument) => instrument.symbol)
  const choices = value === null || symbols.includes(value) ? symbols : [value, ...symbols]
  return (
    <Field label={words.symbol}>
      {({ id, describedBy, invalid }) => (
        <SelectMenu
          id={id}
          describedBy={describedBy}
          invalid={invalid}
          value={value}
          onChange={(next) => { onChange(next === NO_VALUE ? null : next) }}
          items={[{ value: NO_VALUE, label: '—' }, ...choices.map((symbol) => ({ value: symbol, label: symbol }))]}
        />
      )}
    </Field>
  )
}
