import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import type { Card } from '../../../shared/schemas/card.ts'
import type { ChartLevelLines, SendConditions } from '../../../shared/schemas/exec-send.ts'
import { formatMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import { definitionFor } from '../../../shared/instrument-definition.ts'
import { useDialogOpen } from '../../app/dialogOpen.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { takeSendRequest, useSendRequested } from '../../app/sendRequest.ts'
import { Button, Dialog, Tooltip, useToast } from '../../design/index.ts'
import { CardFormBody } from '../cards/CardFormBody.tsx'
import { useCardFormSupply } from '../cards/CardFormSupply.ts'
import type { FieldFocus } from '../cards/kinds/types.ts'
import { useCardWrite } from '../cards/useCardWrite.ts'
import { ExecutionRulesBlock } from '../plan-build/PlanBuildParts.tsx'
import { useLapseHold } from '../plan-lapse/useLapseHold.ts'
import { isSim } from '../sim/simClock.ts'
import { readPreflight, sendPlan, type Preflight, type Refusal } from './api.ts'
import { CancelConditions } from './CancelConditions.tsx'
import { conditionsOf, draftOfPlan, draftProblems, type ConditionsDraft } from './conditions.ts'
import { InvalidationRow, OnChartBox } from './LevelLineChecks.tsx'
import { levelLinesOfSend, NO_LEVEL_LINES } from './levelLines.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import { usePlanExecutor } from './PlanExecutorContext.tsx'
import styles from './PlanExecutor.module.css'
import { SendGateRows } from './PlanGateRows.tsx'
import { SETTLE_REFRESH_MS } from './useSettleWatch.ts'

/** How long after his last key the dialog reads his conditions again (UX-10C). */
const CONDITIONS_READ_MS = 300

/**
 * **«ارسال به متاتریدر»** on an open #plan (EXEC-1 item 4, spec §5) — drawn only while the account's switch is on. It
 * opens the confirm dialog; nothing is sent from the card itself. Nothing is ever sent automatically (E-1).
 *
 * **The face of the plan's one primary** (UX-11 item 7, his ruling; UX-11A2, D-1035): «متاتریدر» with a rocket, its name
 * and tooltip the whole «ارسال به متاتریدر» — `OrderPrimary` draws it while the plan has no live order.
 *
 * **The fast plan's last press opens the same dialog** (FAST-PLAN-1, D-1211): it asks core for it by the card's id
 * (`sendRequest.ts`), and this button, the one opener there is, answers. The dialog, its gates and its confirm are unchanged.
 */
export function SendButton({ plan }: { plan: Card }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const { enabled } = usePlanExecutor()
  const [open, setOpen] = useState(false)
  const requested = useSendRequested(plan.id)
  if (!enabled) return null
  return (
    <>
      {requested && <OpenWhenAsked planId={plan.id} onOpen={() => { setOpen(true) }} />}
      <Tooltip text={words.send}>
        <Button size="sm" variant="secondary" icon="rocket" aria-label={words.send} data-executor-send onClick={() => { setOpen(true) }}>{words.sendFace}</Button>
      </Tooltip>
      {/* Out of the card's line: the dialog holds a form now (PLAN-2), and a form is no child of a paragraph. */}
      {open && createPortal(<SendDialog plan={plan} onClose={() => { setOpen(false) }} />, document.body)}
    </>
  )
}

/** Takes the request for this plan once no dialog stands open — the slides' own closes first, and one of his is never covered. Draws nothing. */
function OpenWhenAsked({ planId, onOpen }: { readonly planId: string; readonly onOpen: () => void }) {
  const covered = useDialogOpen()
  useEffect(() => {
    if (!covered && takeSendRequest(planId)) onOpen()
  }, [covered, planId, onOpen])
  return null
}

/**
 * **The confirm dialog**: every number that will be sent, then every gate S1–S10 with ✓ or ✖ (spec §4.1). A ✖ keeps
 * «ارسال» disabled and writes nothing; the server judges every gate again at the press, so a row that turned red
 * while the dialog was open refuses the send and is redrawn.
 *
 * **«اصلاح» fixes a ✖ in place** (PLAN-2 item 2, D-767): on a row a box of the plan can change (`fixFieldOf`), it
 * opens the plan's own form inside this dialog, on that box, with its live rows (item 3). Saving it is an ordinary
 * edit of the card — its history, its draft slot — and the dialog comes back to its rows, judged again. While the form
 * holds an edit, `Esc` and × ask first (UX rule 2) and take him back to the rows, not out.
 *
 * A send that fails keeps the dialog open and says why in a toast (D-818); rows that could not be read say so here.
 *
 * **While S7 waits on a settlement** — a doubt the journal is looking for, or a read after a «not placed» — the rows are read
 * again by themselves every five seconds (EXEC-SENT-1, D-1106): what he waits for here is the server's, not a press of his.
 */
function SendDialog({ plan, onClose }: { plan: Card; onClose: () => void }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const { currency, changed } = usePlanExecutor()
  const supply = useCardFormSupply()
  const [card, setCard] = useState(plan)
  const [fixing, setFixing] = useState<FieldFocus | null>(null)
  const [reads, setReads] = useState(0)
  const [preflight, setPreflight] = useState<Preflight | null>(null)
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  // His cancel conditions (UX-10C): the plan's own «ساعت انقضا» and structural cancel (PLAN-CANCEL-1A), else today's rule
  // and no price — what the server is asked is `asked`; what he changes here never rewrites the plan.
  const priceScale = definitionFor(supply.instruments, card.symbol)?.price_scale ?? null
  const [planned] = useState<ConditionsDraft>(() => draftOfPlan(plan, priceScale, !isSim()))
  const [draft, setDraft] = useState<ConditionsDraft>(planned)
  const askable = draftProblems(draft, priceScale).length === 0
  // The plan's two level lines on the chart (CHART-1, D-1135): null — as stored, which the dialog's read says.
  const [lines, setLines] = useState<ChartLevelLines | null>(null)
  const stored = preflight?.chart_lines ?? NO_LEVEL_LINES
  const shown = lines ?? stored
  const offered = { cancel: !isSim() && draft.price.trim() !== '' && draftProblems(draft, priceScale).every((one) => one.field !== 'price'), invalidation: !isSim() && card.invalidation_level_scaled !== null && priceScale !== null }
  const asked = JSON.stringify(conditionsOf(draft))
  const say = useToast()
  const untouched = useRef(true)
  // While this dialog is open the plan is never closed under him (UX-11 item 14 (iv), D-1037).
  useLapseHold(plan.id)
  const write = useCardWrite({
    accountId: supply.accountId, card, kindId: card.kind, source: undefined, onCancel: () => { setFixing(null) },
    onSaved: (_id, saved) => {
      if (saved !== undefined) setCard(saved)
      setFixing(null)
      setReads((n) => n + 1)
      supply.afterWrite()
    },
  })

  useEffect(() => {
    if (!askable) return undefined
    // Read again as he types, a moment after the last key — each read judged on the server at its own instant.
    const abort = new AbortController()
    const timer = window.setTimeout(() => {
      readPreflight(card.id, JSON.parse(asked) as SendConditions, abort.signal).then(
        (answer) => { setLoadError(null); setPreflight(answer) },
        (cause: unknown) => { if (!abort.signal.aborted) setLoadError(cause instanceof Error ? cause.message : String(cause)) },
      )
    }, reads === 0 && asked === JSON.stringify(conditionsOf(planned)) ? 0 : CONDITIONS_READ_MS)
    return () => { window.clearTimeout(timer); abort.abort() }
  }, [card.id, reads, asked, askable])

  const s7 = preflight?.verdict.rows.find((row) => row.gate === 'S7')?.reason.key
  const settling = fixing === null && (s7 === 'plan-unknown' || s7 === 'settle-read')
  useEffect(() => {
    if (!settling) return undefined
    const timer = window.setInterval(() => { setReads((n) => n + 1) }, SETTLE_REFRESH_MS)
    return () => { window.clearInterval(timer) }
  }, [settling])

  const redraw = (refusal: Refusal | null): void => { if (refusal !== null && preflight !== null) setPreflight({ ...preflight, ...refusal }) }
  const send = async (): Promise<void> => {
    setBusy(true)
    try {
      const outcome = await sendPlan(card.id, conditionsOf(draft), levelLinesOfSend(offered, shown, stored))
      if ('sent' in outcome) {
        changed()
        onClose()
      } else redraw(outcome.refused)
    } catch (cause) {
      say({ key: 'executor-send', tone: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      setBusy(false)
    }
  }
  const fix = (field: FieldFocus): void => {
    untouched.current = true
    setFixing(field)
  }

  const money = (minor: number): string => `${formatMinor(minor)} ${currency}`
  const preview = preflight?.preview
  const rows: readonly (readonly [string, string | null])[] = preview === undefined ? [] : [
    [words.rows.entry, preview.entry], [words.rows.sl, preview.sl], [words.rows.tp, preview.tp], [words.rows.lots, preview.lots],
    [words.rows.risk, preview.risk_minor === null ? null : words.riskValue(money(preview.risk_minor), preview.risk_pct_bp === null ? null : formatScaled(preview.risk_pct_bp, 100))],
    [words.rows.rr, preview.rr_hundredths === null ? null : formatScaled(preview.rr_hundredths, 100)],
  ]
  const sendable = fixing === null && askable && preflight?.verdict.sendable === true && preflight.conditions.sendable
  return (
    <Dialog
      open title={words.dialogTitle}
      dirty={() => fixing !== null && !untouched.current}
      onClose={fixing === null ? onClose : write.handleClose}
      // While the form is open its own Save and Cancel are the dialog's buttons; «ارسال» waits for the rows.
      {...(fixing !== null ? {} : { footer: (
        <>
          <Button variant="secondary" onClick={onClose}>{words.cancel}</Button>
          <Button variant="primary" disabled={!sendable || busy} data-executor-confirm onClick={() => { void send() }}>{words.confirm}</Button>
        </>
      ) })}
    >
      {fixing !== null ? (
        <div data-executor-fixing={fixing}>
          <CardFormBody target={{ mode: 'edit', card }} day={card.day} untouched={untouched} focus={fixing} onSubmit={write.handleSubmit} onClose={write.handleClose} />
        </div>
      ) : (
        <>
          {preflight === null && loadError === null && <p className={styles.muted}>{words.checking}</p>}
          {preview !== undefined && (
            <dl className={styles.numbers} data-executor-preview>
              {rows.map(([label, value]) => (
                <div key={label} className={styles.number}><dt>{label}</dt><dd dir="ltr">{value ?? words.unknown}</dd></div>
              ))}
            </dl>
          )}
          {/* When it is cancelled, if it has not filled (UX-10C): a time always, a Bid level where his journal offers one. */}
          {preview !== undefined && (
            <CancelConditions draft={draft} onChange={setDraft} verdict={preflight?.conditions ?? null} priceScale={priceScale} priceOffered={!isSim()} planned={planned}>
              {offered.cancel && <OnChartBox which="cancel" checked={shown.cancel} disabled={busy} onChange={(cancel) => { setLines({ ...shown, cancel }) }} />}
            </CancelConditions>
          )}
          {preview !== undefined && offered.invalidation && card.invalidation_level_scaled !== null && priceScale !== null && (
            <InvalidationRow level={formatScaled(card.invalidation_level_scaled, priceScale)} checked={shown.invalidation} disabled={busy} onChange={(invalidation) => { setLines({ ...shown, invalidation }) }} />
          )}
          {/* What he wrote to do once it fills (PLAN-3, D-838) — read-only here; SIG-A evaluates it. */}
          <ExecutionRulesBlock card={card} priceScale={priceScale} />
          {preflight !== null && <SendGateRows rows={preflight.verdict.rows} currency={currency} onFix={fix} onSaid={() => { setReads((n) => n + 1) }} />}
          {preflight !== null && !preflight.verdict.sendable && <p className={styles.muted} data-executor-blocked>{words.blocked}</p>}
        </>
      )}
      {loadError !== null && <p className={styles.error} role="alert">{loadError}</p>}
    </Dialog>
  )
}
