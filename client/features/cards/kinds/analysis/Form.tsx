import { useState } from 'react'

import { composeBody, splitBody } from '../../../../../shared/ai/scenario.ts'
import { SymbolSchema, type Timeframe } from '../../../../../shared/schemas/primitives.ts'
import { AuthorField } from '../../author/AuthorField.tsx'
import { useAuthor } from '../../author/useAuthor.ts'
import { BodyField, TimeframeField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { useDayCards } from '../../dayCards.ts'
import { SmallWindowOrderContext } from '../../smallWindow.ts'
import { asTimeframe, FORM_LEVEL, fieldErrors } from '../../validation.ts'
import type { CardFormProps, CardPayload } from '../types.ts'
import { AnalysisSymbolField, prefilledAnalysisSymbol } from './AnalysisSymbolField.tsx'
import { ScenarioFields, useIncompleteSentence } from './scenario/ScenarioFields.tsx'
import { draftOfScenario, scenarioDraftOf, scenarioDraftText, scenarioOfDraft, type ScenarioCheck, type ScenarioDraft } from './scenario/scenarioDraft.ts'

/**
 * Chart reading: what the market is doing. Its columns are `body`, `timeframe` and — since UX-4 — who wrote it,
 * which is what `AnalysisPayloadSchema` declares; that schema is also what judges them below, so the messages shown
 * here are not a second copy of the rules (D-046). Where a pasted card was copied from is the server's, and is not sent.
 *
 * **His own scenario** (UX-7 item 8, D-844): «افزودن سناریو» opens its boxes; the save writes them into the body as the
 * block the parser reads (`composeBody`), and an edit splits it back out (`splitBody`) — the body box only ever shows
 * his words. An open scenario that does not read refuses the save, as any box that does not read does.
 */
export function AnalysisForm({
  card,
  day,
  definition,
  images,
  instruments,
  draftKey,
  onSubmit,
  onCancel,
}: CardFormProps) {
  const [opened] = useState(() => splitBody(card?.body ?? ''))
  const openedScenario = opened.scenario === null ? null : draftOfScenario(opened.scenario)
  const [body, setBody] = useState(opened.text)
  const [scenario, setScenario] = useState<ScenarioDraft | null>(openedScenario)
  const [timeframe, setTimeframe] = useState<Timeframe | null>(card?.timeframe ?? null)
  // BRK-1 (D-871): a new one opens with the day's one symbol, an edit with its own — his to change.
  const dayCards = useDayCards()
  const [openedSymbol] = useState(() => (card === undefined ? prefilledAnalysisSymbol(day, dayCards) : card.analysis_symbol))
  const [symbol, setSymbol] = useState<string | null>(openedSymbol)
  const author = useAuthor(card)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [refusal, setRefusal] = useState<Extract<ScenarioCheck, { ok: false }> | null>(null)
  const incomplete = useIncompleteSentence()

  function buildPayload(): CardPayload | null {
    const check = scenario === null ? null : scenarioOfDraft(scenario, instruments)
    // A scenario of his names its symbol, as Claude's does — the card's then (BRK-1, D-871); else the selector's.
    const named = check?.ok === true ? SymbolSchema.safeParse(check.scenario.symbol) : null
    const payload = { body: composeBody(body, check?.ok === true ? check.scenario : null), timeframe, analysis_symbol: named === null ? symbol : (named.success ? named.data : null), ...author.columns }
    const found = fieldErrors(definition.schema, payload)
    if (check !== null && !check.ok) {
      const sentence = incomplete(check)
      if (sentence !== null) found[FORM_LEVEL] = sentence
    }
    setErrors(found)
    setRefusal(check !== null && !check.ok ? check : null)
    return Object.keys(found).length === 0 && (check === null || check.ok) ? payload : null
  }

  // In a small window the text is the main box (UX-13 item 11-1, his Q2 = B; D-1172): the frame's day and time fold to one line.
  return (
    <SmallWindowOrderContext value="text-first">
      <CardFormFrame
        card={card}
        day={day}
        definition={definition}
        {...(images !== undefined ? { images } : {})}
        {...(errors[FORM_LEVEL] !== undefined ? { formError: errors[FORM_LEVEL] } : {})}
        buildPayload={buildPayload}
        onSubmit={onSubmit}
        onCancel={onCancel}
        // The kind's own fields, for the draft. `timeframe` goes in as a string and comes back
        // through `asTimeframe`, which refuses anything the schema does not declare — a draft is
        // untrusted input like any other (see `draft.ts`). The scenario's boxes likewise (`scenarioDraftOf`).
        draftKey={draftKey}
        draftValues={{ body, timeframe: timeframe ?? '', scenario: scenarioDraftText(scenario), analysis_symbol: symbol ?? '', ...author.draft }}
        baselineValues={{ body: opened.text, timeframe: card?.timeframe ?? '', scenario: scenarioDraftText(openedScenario), analysis_symbol: openedSymbol ?? '', ...author.baseline }}
        onRestoreDraft={(values) => {
          setBody(values.body ?? '')
          setTimeframe(asTimeframe(values.timeframe))
          setScenario(scenarioDraftOf(values.scenario))
          const restored = SymbolSchema.safeParse(values.analysis_symbol)
          setSymbol(restored.success ? restored.data : null)
          author.restore(values)
        }}
      >
        <BodyField
          value={body}
          onChange={setBody}
          autoFocus
          {...(errors.body !== undefined ? { error: errors.body } : {})}
        />
        <ScenarioFields draft={scenario} onChange={(next) => { setScenario(next); setRefusal(null) }} instruments={instruments} refusal={refusal} />
        <TimeframeField
          value={timeframe}
          onChange={setTimeframe}
          {...(errors.timeframe !== undefined ? { error: errors.timeframe } : {})}
        />
        {/* One «نماد» on the form: while his scenario is open, its own box names the symbol (D-871). */}
        {scenario === null && <AnalysisSymbolField value={symbol} onChange={setSymbol} instruments={instruments} />}
        <AuthorField state={author} {...(errors.author_source_id !== undefined ? { error: errors.author_source_id } : {})} />
      </CardFormFrame>
    </SmallWindowOrderContext>
  )
}
