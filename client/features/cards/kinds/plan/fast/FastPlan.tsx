import { useDirection } from '@radix-ui/react-direction'
import { useEffect, useRef, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react'

import { useWords } from '../../../../../app/locale/useWords.ts'
import { ActionRow, Arrow, Button, Tooltip } from '../../../../../design/index.ts'
import { DraftNotice } from '../../../DraftNotice.tsx'
import { dayStepOf, isBareKey } from '../../../keymap.ts'
import { useKindLabel } from '../../../kindLabel.ts'
import { CARDS_WORDS } from '../../../locale/index.ts'
import { saveByChord, useSaveChord } from '../../../useSaveChord.ts'
import type { PlanFormState } from '../usePlanFormState.ts'
import { AskedSlide } from './AskedSlide.tsx'
import styles from './FastPlan.module.css'
import { FAST_PLAN_WORDS } from './locale/index.ts'
import { OptionalSlide } from './OptionalSlide.tsx'
import { arrowStep, ASKED, atEdge, isOptional, OPTIONAL, tileFrom, type SlideId } from './slides.ts'
import { useFastSteps, type PlanChecks } from './useFastSteps.ts'

/** A hairline a question; the risk block is a correction, not one of them. */
const TRACK: readonly SlideId[] = [...ASKED, ...OPTIONAL]

/**
 * **«پلن سریع» — the plan form as slides** (FAST-PLAN-1, D-1213; the owner's brief, 2026-12-17): the symbol, the side and the play,
 * the entry, the stop, the target, one at a time — the risk block only when a check fails — then the structural cancel, the expiry
 * and the invalidation, each optional, and «ارسال به متاتریدر» beside them (slides 7–9, D-1229). **A second
 * layout of one form**: its state, its payload, its draft and its save are `usePlanFormState` and `useCardFormSave`, the very
 * ones the main form uses, so the card it makes is the card the main form makes — and no rule of a plan is written here.
 *
 * What it needs of the executor arrives as props from `Form.tsx`: `sends`, whether the account sends from the journal;
 * `checks`, the rows that fail; `riskWith`, the form's own risk block showing the rows named.
 *
 * The focus is always on what is asked: the box, its text selected, so a pasted price replaces it and brings the next slide.
 */
export function FastPlan({ plan, sends, checks, riskWith }: {
  readonly plan: PlanFormState
  readonly sends: boolean
  readonly checks: PlanChecks
  readonly riskWith: (rows: readonly string[]) => ReactNode
}) {
  const words = useWords(CARDS_WORDS)
  const fast = useWords(FAST_PLAN_WORDS)
  const kindLabel = useKindLabel()
  const rtl = useDirection() === 'rtl'
  const chord = useSaveChord()
  const { state, rows, save, sidePicked, step, said, refusals, open, ended, onPasted, onSymbol, onSide, onExpiry } = useFastSteps(plan, sends, checks)
  const slide = useFocusAsked(state.at)
  const last = useRef<HTMLButtonElement>(null)

  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>): void => {
    chord.onKeyDown(event)
    if (event.defaultPrevented || !isBareKey(event)) return
    const box = event.target instanceof HTMLInputElement ? event.target : null
    if (event.key === 'Enter' && (box !== null || event.repeat)) {
      event.preventDefault() // a held Enter is one press: it never answers the slide after the one it was pressed on
      if (event.repeat) return
      if (ended) last.current?.focus() // an empty last slide: Enter brings him to the last press, and the press stays his
      else saveByChord(event.currentTarget)
      return
    }
    const way = dayStepOf(event.key, rtl ? 'rtl' : 'ltr')
    if (way !== null && atEdge(event.key, box === null ? null : { start: box.selectionStart, end: box.selectionEnd, length: box.value.length }, box === null || getComputedStyle(box).direction !== 'rtl' ? 'ltr' : 'rtl')) {
      event.preventDefault()
      const walk = arrowStep(state.at, way)
      if (walk !== null) step(walk)
      return
    }
    const tiles = [...(slide.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])]
    const at = tiles.findIndex((tile) => tile === event.target)
    const to = at < 0 ? null : tileFrom(event.key, at, tiles.length)
    if (to === null) return
    event.preventDefault()
    tiles[to]?.focus()
  }

  /** What went into this slide's box: a paste is a forward step, a keystroke takes back what was said of the last figure. */
  const onInput = (event: FormEvent<HTMLDivElement>): void => {
    const native = event.nativeEvent
    if ('inputType' in native && native.inputType === 'insertFromPaste') onPasted()
    else step({ type: 'changed' })
  }

  // What the form refused that no slide asks — a save never fails in silence — the risk block's own refusal, and the pause's line.
  const line = save.birth.line ?? (state.at === 'risk' ? said : undefined) ?? Object.values(plan.errors)[0]

  return (
    <form
      ref={chord.form} className={styles.form} data-fast-plan={state.at} onKeyDown={onKeyDown}
      onSubmit={(event) => { event.preventDefault(); step({ type: ended ? 'send' : 'forward' }) }}
    >
      <DraftNotice prompt={save.draft.prompt} onAccept={save.draft.accept} onDismiss={save.draft.dismissNotice} onDiscard={save.draft.discard} />
      <div className={styles.track} aria-hidden="true">
        {TRACK.map((id, index) => <span key={id} className={styles.step} data-done={index <= TRACK.indexOf(state.at === 'risk' ? 'target' : state.at) ? '' : undefined} />)}
      </div>
      <div ref={slide} key={state.at} className={styles.slide} data-slide={state.at} data-way={state.way} onInput={onInput}>
        {state.at === 'risk'
          ? riskWith(rows)
          : isOptional(state.at)
            ? <OptionalSlide at={state.at} accountId={plan.accountId} box={plan.box} errors={refusals} onChanged={() => { step({ type: 'changed' }) }} onExpiry={onExpiry} />
            : <AskedSlide at={state.at} plan={plan} sidePicked={sidePicked} error={said} onSymbol={onSymbol} onSide={onSide} onChanged={() => { step({ type: 'changed' }) }} />}
      </div>
      <ActionRow ground="dialog" message={line === undefined ? undefined : <p className={styles.error} role="alert" data-form-refusal>{line}</p>}>
        <Tooltip text={fast.previous}><Button variant="ghost" aria-label={fast.previous} disabled={state.at === 'symbol' || save.saving} data-fast-previous onClick={() => { step({ type: 'back' }) }}><Arrow towards="start" /></Button></Tooltip>
        <Tooltip text={fast.next}><Button variant="ghost" aria-label={fast.next} disabled={save.saving || state.judging || ended} data-fast-next onClick={() => { step({ type: 'forward' }) }}><Arrow towards="end" /></Button></Tooltip>
        <Button ref={last} variant="primary" disabled={!open || save.saving} aria-disabled={save.birth.shut || undefined} data-fast-send onClick={() => { step({ type: 'send' }) }}>
          {save.saving ? words.form.saving : state.judging ? fast.checking : sends ? fast.send : words.kinds.add(kindLabel)}
        </Button>
      </ActionRow>
    </form>
  )
}

/**
 * **The focus follows the question**: the box the slide asks for, its text selected; on a slide of tiles, the one in the Tab
 * order of the group it asks. The first slide once more on the next frame — the dialog focuses its own first control as it
 * opens, after this effect.
 */
function useFocusAsked(at: SlideId): RefObject<HTMLDivElement | null> {
  const slide = useRef<HTMLDivElement>(null)
  const opened = useRef(false)
  useEffect(() => {
    focusAsked(slide.current)
    if (opened.current) return
    opened.current = true
    const frame = requestAnimationFrame(() => { focusAsked(slide.current) })
    return () => { cancelAnimationFrame(frame) }
  }, [at])
  return slide
}

function focusAsked(slide: HTMLElement | null): void {
  const box = slide?.querySelector<HTMLInputElement>('input:not([disabled])')
  if (box != null) {
    box.focus()
    box.select()
    return
  }
  slide?.querySelector<HTMLElement>('[data-asks] [tabindex="0"]')?.focus()
}
