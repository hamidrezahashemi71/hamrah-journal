import { parseQualityAnswer } from '../../../shared/ai/quality.ts'
import type { QualityLabel } from '../../../shared/schemas/ai-quality-label.ts'
import { figuresOf, latinDigits, measuredFiguresOf } from './figures.ts'
import type { QualityItem, QualityPack } from './quality-pack.ts'

/**
 * **A blind quality answer, judged before any label is kept** (SIG-A engine, D-860). Pure. The evening draft's rules,
 * no more (scope-warden's cut): the block reads; each ref once and one the pack offered; and every figure of every
 * sentence is one the pack prints (`figuresOf`, the ids taken out) — a label that needed a figure nobody measured is
 * refused whole, naming the first.
 */
export type QualityVerdict =
  | { readonly ok: true; readonly labels: readonly (QualityItem & { readonly label: QualityLabel; readonly why: string })[] }
  | { readonly ok: false; readonly reason: 'UNREADABLE' | 'REFS' }
  | { readonly ok: false; readonly reason: 'INVENTED'; readonly figure: string }

export function judgeQualityAnswer(text: string, pack: QualityPack): QualityVerdict {
  const answer = parseQualityAnswer(latinDigits(text))
  if (answer === null) return { ok: false, reason: 'UNREADABLE' }

  const known = new Set(measuredFiguresOf(pack.text))
  for (const { why } of answer.quality) {
    const orphan = figuresOf(why).find((figure) => !known.has(figure))
    if (orphan !== undefined) return { ok: false, reason: 'INVENTED', figure: orphan }
  }

  const refs = answer.quality.map((entry) => entry.ref)
  if (new Set(refs).size !== refs.length) return { ok: false, reason: 'REFS' }
  const labels = []
  for (const entry of answer.quality) {
    const item = pack.items.find((one) => one.ref === entry.ref)
    if (item === undefined) return { ok: false, reason: 'REFS' }
    labels.push({ ...item, label: entry.label === 'high' ? 'HIGH' as const : 'LOW' as const, why: entry.why })
  }
  return { ok: true, labels }
}
