import { definitionFor } from '../../../../../../shared/instrument-definition.ts'
import { GRADES } from '../../../../../../shared/schemas/grade.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { Button, ChipGroup, Field, TextInput } from '../../../../../design/index.ts'
import { DirectionField, PriceField, RiskGroup, RiskPair, RiskRow, SymbolField } from '../../../risk/RiskFields.tsx'
import { RISK_WORDS } from '../../../risk/locale/index.ts'
import { SCENARIO_WORDS } from './locale/index.ts'
import { emptyScenario, type ScenarioCheck, type ScenarioDraft, type ScenarioField } from './scenarioDraft.ts'

type Refusal = Extract<ScenarioCheck, { ok: false }>

/**
 * **«افزودن سناریو»** (UX-7 item 8, D-844) — on a hand-written #analysis, the boxes of one scenario, inline in the form
 * (no modal over a modal). Closed, it is one button; open, the boxes in the order he decides them — symbol, side, the
 * three prices, the trigger and the invalidation, then the optional grade — and «حذف سناریو». What it writes is the
 * block the parser reads (`composeBody`); he never sees it. The position's own boxes and words, so a scenario reads as
 * a plan does.
 */
export function ScenarioFields({ draft, onChange, instruments, refusal }: {
  draft: ScenarioDraft | null
  onChange: (draft: ScenarioDraft | null) => void
  instruments: readonly Instrument[]
  /** The save's refusal after a press, else null — the boxes that do not read say so under themselves. */
  refusal: Refusal | null
}) {
  const words = useWords(SCENARIO_WORDS)
  const risk = useWords(RISK_WORDS)
  if (draft === null) {
    return (
      <Button variant="ghost" size="sm" onClick={() => { onChange(emptyScenario(instruments)) }} data-scenario-add>
        {words.add}
      </Button>
    )
  }

  const set = (field: keyof ScenarioDraft) => (value: string): void => { onChange({ ...draft, [field]: value }) }
  const scale = definitionFor(instruments, draft.symbol === '' ? null : draft.symbol)?.price_scale ?? null
  const priceError = (field: 'entry' | 'stop' | 'target'): string | undefined =>
    refusal?.unreadable.includes(field) === true ? (scale === null ? risk.refuse.awaitingScale : (risk.refuse.price(draft[field], scale) ?? undefined)) : undefined
  const price = (field: 'entry' | 'stop' | 'target', label: string) => {
    const error = priceError(field)
    return <PriceField label={label} value={draft[field]} onChange={set(field)} priceScale={scale} {...(error === undefined ? {} : { error })} />
  }
  const line = (field: 'trigger' | 'invalidation', label: string) => (
    <Field label={label}>
      {({ id, describedBy, invalid }) => (
        <TextInput id={id} aria-describedby={describedBy} invalid={invalid} value={draft[field]} maxLength={500} onChange={(event) => { set(field)(event.target.value) }} data-scenario-field={field} />
      )}
    </Field>
  )

  return (
    <div data-scenario-fields>
      <RiskGroup legend={words.legend}>
        <RiskPair>
          <SymbolField value={draft.symbol === '' ? null : draft.symbol} onChange={(symbol) => { set('symbol')(symbol ?? '') }} instruments={instruments} />
          <DirectionField value={draft.direction === '' ? null : draft.direction} onChange={set('direction')} />
        </RiskPair>
        <RiskRow>
          {price('entry', words.entry)}
          {price('stop', risk.position.stop)}
          {price('target', risk.position.target)}
        </RiskRow>
        {line('trigger', words.trigger)}
        {line('invalidation', words.invalidation)}
        <ChipGroup
          name="scenario-grade"
          label={words.grade}
          chips={GRADES.map((grade) => ({ value: grade, label: grade }))}
          value={draft.grade === '' ? null : draft.grade}
          onChange={(grade) => { set('grade')(grade ?? '') }}
        />
      </RiskGroup>
      <Button variant="ghost" size="sm" onClick={() => { onChange(null) }} data-scenario-remove>
        {words.remove}
      </Button>
    </div>
  )
}

/** The save's sentence for the boxes left empty, by their labels in his order — or null when none is. */
export function useIncompleteSentence(): (refusal: Refusal) => string | null {
  const words = useWords(SCENARIO_WORDS)
  const risk = useWords(RISK_WORDS)
  const labels: Record<ScenarioField, string> = {
    symbol: risk.fields.symbol, direction: risk.fields.direction, entry: words.entry, stop: risk.position.stop,
    target: risk.position.target, trigger: words.trigger, invalidation: words.invalidation,
  }
  return (refusal) => (refusal.missing.length === 0 ? null : words.incomplete(refusal.missing.map((field) => labels[field]).join(words.list)))
}
