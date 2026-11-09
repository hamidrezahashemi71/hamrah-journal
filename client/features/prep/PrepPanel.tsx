import { useState } from 'react'

import type { PrepCardView } from '../../../shared/prep/view.ts'
import { formatScaled } from '../../../shared/price.ts'
import { TRADABLE_PREP_KINDS } from '../../../shared/schemas/prep.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { PLAN_BUILD_WORDS } from '../plan-build/locale/index.ts'
import { usePlanPress } from '../plan-build/usePlanPress.ts'
import { confirmPrep } from './api.ts'
import { PREP_WORDS } from './locale/index.ts'
import { clockOf, crossLine, factLine, planBodyOf, recordLine, sideLine } from './panel.ts'
import styles from './PrepPanel.module.css'

/**
 * **Under the prep card «پرپ خودکار 09:30»** (PREP-1, D-940 … D-942): SIG-A's row of record beside the indicator's
 * reading, the warning when they differ, the four levels a plan may be built on — one «ساخت #plan» each, its side said
 * on it (R2) — and «تأیید پرپ» with the day fact. Compact rows (UX rule 9), tokens only (DS-1); MM and RN are in the
 * card's text as targets and magnets, never a button. Without `onPlan` (a page that cannot open a plan form) the levels
 * are shown with no button.
 */
export function PrepPanel({ cardId, accountId, view, instruments, onPlan }: {
  cardId: string
  accountId: string
  view: PrepCardView
  instruments: readonly Instrument[]
  onPlan: ((seed: CardSeed) => void) | undefined
}) {
  const words = useWords(PREP_WORDS)
  const build = useWords(PLAN_BUILD_WORDS)
  const say = useToast()
  const { reading, press } = usePlanPress(accountId, instruments, onPlan ?? (() => undefined))
  const [saving, setSaving] = useState(false)
  const warning = crossLine(view, words)

  async function confirm(): Promise<void> {
    setSaving(true)
    try {
      await confirmPrep(view.run_id, accountId)
      say({ key: 'prep-confirm', tone: 'success', text: words.saved })
    } catch {
      say({ key: 'prep-confirm', tone: 'error', text: words.failed })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={styles.panel} data-prep-panel={view.run_id}>
      <p className={styles.line} dir="auto" data-prep-record>{recordLine(view, words)}</p>
      {warning === null ? null : <p className={styles.warning} dir="auto" role="status" data-prep-differ>⚠ {warning}</p>}
      <p className={styles.quiet} dir="auto">{sideLine(view, words)}</p>
      <ul className={styles.levels}>
        {view.levels.map((level) => {
          const key = `prep-${level.kind}`
          return (
            <li key={level.kind} className={styles.level} data-prep-level={level.kind}>
              <span>{level.kind}</span>
              <span className="tabular" dir="ltr">{formatScaled(level.price_scaled, view.price_scale)}</span>
              <span className={styles.quiet} dir="ltr">×{level.touches_48h}</span>
              {onPlan === undefined ? null : (
                <Button size="sm" variant="ghost" disabled={reading !== null} aria-busy={reading === key} data-plan-build={key}
                  onClick={() => void press(key, { account_id: accountId, prep_card_id: cardId, item: TRADABLE_PREP_KINDS.indexOf(level.kind) }, level.side, (facts) => planBodyOf(facts, words))}>
                  {reading === key ? build.reading : build.zone[level.side]}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      <div className={styles.footer}>
        {view.confirmed_at === null
          ? <Button size="sm" variant="secondary" disabled={saving} onClick={() => void confirm()} data-prep-confirm>{saving ? words.confirming : words.confirm}</Button>
          : <span className={styles.quiet} dir="auto">{words.confirmed(clockOf(view.confirmed_at))}</span>}
        <span className={view.fact.done ? styles.done : styles.quiet} dir="auto" data-prep-fact={view.fact.done ? 'done' : 'not-done'}>{factLine(view, words)}</span>
      </div>
    </div>
  )
}
