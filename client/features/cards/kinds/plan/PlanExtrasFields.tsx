import { drawnCandidates } from '../../../../../shared/card-kinds/link.ts'
import type { CardKindDefinition } from '../../../../../shared/card-kinds/types.ts'
import { SCENARIO_LABEL_MAX } from '../../../../../shared/schemas/scenario.ts'
import { useWords } from '../../../../app/locale/useWords.ts'
import { Field, Select, TextInput } from '../../../../design/index.ts'
import { usePlanLinks } from '../../../plan-link/planLinks.ts'
import { SCENARIO_WORDS } from '../../../scenarios/locale/index.ts'
import { useScenarios } from '../../../scenarios/scenarios.ts'
import scenarioStyles from '../../../scenarios/Scenario.module.css'
import { useDayCards } from '../../dayCards.ts'
import { EntryTypeSchema } from '../../../../../shared/schemas/entry-type.ts'
import { EntryTypeChips } from '../../../entry-type/EntryTypeChips.tsx'
import { firstTouchRow } from '../../../entry-type/firstTouch.ts'
import { useDayRules } from '../../../day-rules/dayRules.ts'
import { GateLine } from '../../../sizing/GateLine.tsx'
import { SIZING_WORDS } from '../../../sizing/locale/index.ts'
import { useCardFormSupply } from '../../CardFormSupply.ts'
import { useKindName } from '../index.ts'
import { PlayChips } from '../../../plays/PlayChips.tsx'
import { alternativeChoices, choiceName, type CardChoice, type PlanExtras } from './planExtras.ts'

/**
 * **A plan's play, and its scenario** (PLAN-1; the play since PLAY-1A, D-992): the play he means to take it with — one
 * press, never blank on a save (his Q4; the form refuses, `playMissing`) — his name for this alternative, the plan it is
 * an either/or with, and the analysis it was drawn from. The other three are his to leave blank.
 *
 * Plain boxes, so the keyboard reaches each in order. The scenario's name is `dir="auto"`: «فروش از سقف» and
 * "Sell high" both sit right in it (UX rule 5).
 *
 * **Nothing here writes.** The three columns ride the card's save; the alternative is told to the scenario route by
 * the form, after the card exists (`planExtras.ts`).
 */
export function PlanExtrasFields({ cardId, day, definition, extras, errors, onChange }: {
  cardId: string | undefined
  /** The day the form is on: an option of another day says which. */
  day: string
  definition: CardKindDefinition
  extras: PlanExtras
  errors: Readonly<Record<string, string>>
  onChange: (next: PlanExtras) => void
}) {
  const words = useWords(SCENARIO_WORDS)
  const sizingWords = useWords(SIZING_WORDS)
  const { accountId } = useCardFormSupply()
  const entryType = EntryTypeSchema.safeParse(extras.entryType).data ?? null
  const firstTouch = firstTouchRow(entryType, useDayRules(accountId)?.first_touch_warning ?? null, sizingWords.gates)
  const { members } = useScenarios()
  const { openPlans } = usePlanLinks()
  const dayCards = useDayCards()
  const nameOf = useKindName()

  const alternatives = alternativeChoices(cardId, openPlans, members, nameOf(definition.id), day)
  const analyses: CardChoice[] = drawnCandidates(dayCards, definition.id).map((card) => ({
    id: card.id,
    // An analysis is read by its first line: it has no name of its own, and its kind's name alone would name them all alike.
    name: choiceName({ ...card, label: firstLine(card.body) }, '', day),
  }))
  // The analysis it already names, when that card is on another day: kept as a choice, so a save never drops it.
  const kept = extras.analysis !== '' && !analyses.some((one) => one.id === extras.analysis) ? [{ id: extras.analysis, name: words.analysisKept }] : []

  return (
    <>
      <PlayChips name="plan-play" value={extras.setup} error={errors.setup_id} onChange={(setup) => { onChange({ ...extras, setup }) }} />
      <EntryTypeChips value={entryType} onChange={(next) => { onChange({ ...extras, entryType: next ?? '' }) }} />
      {/* His «تاچ اول» warning, moved here from the sizing panel (UX-10A item 4, D-1015): a warning only — the plan saves. */}
      {firstTouch !== null && <GateLine mark="warn" gate={{ attribute: 'data-plan-gate', value: firstTouch.key }}>{firstTouch.text}</GateLine>}
      <fieldset className={scenarioStyles.group} data-scenario-fields>
        <legend className={scenarioStyles.legend}>{words.legend}</legend>
        <div className={scenarioStyles.row}>
          <Field label={words.label} {...(errors.scenario_label !== undefined ? { error: errors.scenario_label } : {})}>
            {({ id, describedBy, invalid }) => (
              <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="auto" maxLength={SCENARIO_LABEL_MAX} value={extras.label} data-scenario-field="label" onChange={(event) => { onChange({ ...extras, label: event.target.value }) }} />
            )}
          </Field>
          <Choice label={words.alternativeTo} none={words.none} field="alternative" value={extras.alternativeTo} choices={alternatives} onChange={(alternativeTo) => { onChange({ ...extras, alternativeTo }) }} />
          <Choice label={words.analysis} none={words.none} field="analysis" value={extras.analysis} choices={[...analyses, ...kept]} error={errors.analysis_card_id} onChange={(analysis) => { onChange({ ...extras, analysis }) }} />
        </div>
      </fieldset>
    </>
  )
}

/** One of the two selects: a blank choice, then the cards. A value the list does not hold is shown as blank, never guessed. */
function Choice({ label, none, field, value, choices, error, onChange }: {
  label: string
  none: string
  field: string
  value: string
  choices: readonly CardChoice[]
  error?: string | undefined
  onChange: (next: string) => void
}) {
  return (
    <Field label={label} {...(error !== undefined ? { error } : {})}>
      {({ id, describedBy, invalid }) => (
        <Select id={id} aria-describedby={describedBy} invalid={invalid} value={choices.some((one) => one.id === value) ? value : ''} data-scenario-field={field} onChange={(event) => { onChange(event.target.value) }}>
          <option value="">{none}</option>
          {choices.map((choice) => <option key={choice.id} value={choice.id}>{choice.name}</option>)}
        </Select>
      )}
    </Field>
  )
}

const FIRST_LINE_MAX = 40

/** The first line of an analysis, cut to fit an option. Empty when it has no words — its time then names it. */
function firstLine(body: string): string {
  const line = body.split('\n')[0]?.trim() ?? ''
  return Array.from(line).length <= FIRST_LINE_MAX ? line : `${Array.from(line).slice(0, FIRST_LINE_MAX).join('')}…`
}
