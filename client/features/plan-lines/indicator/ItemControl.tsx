import { useId, useState, type ReactNode } from 'react'

import { useWords } from '../../../app/locale/useWords.ts'
import { Select, StepperInput } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { PLAN_LINES_WORDS } from '../locale/index.ts'
import { hundredthsOf, hundredthsText, type ItemShown } from './indicatorItems.ts'
import { itemWordsOf } from './itemWords.ts'
import styles from './IndicatorTab.module.css'

/**
 * **One declared switch, as its type draws it** (CHART-1, the plan's §2.2; D-1134): a `flag` a checkbox, `hundredths` the
 * shelf's stepper within the item's own least, most and step (`alert_atr5_h`: 0.25–3.00 by 0.25), a `color` the native
 * colour well in a `--border-control` ring, a `choice` the native select. Its name is the locale's when there is one,
 * else the indicator's own English label; «طبق ورودی اندیکاتور» under a value that is the input's.
 */
export function ItemControl({ shown, busy, onChange }: { readonly shown: ItemShown; readonly busy: boolean; readonly onChange: (value: string) => void }) {
  const words = useWords(PLAN_LINES_WORDS)
  const common = useWords(COMMON_WORDS)
  const id = useId()
  const { item, value, source } = shown
  const named = itemWordsOf(words.item, item)
  const fromInput = source === 'input' && <span className={styles.input} data-item-source="input">{words.ind.fromInput}</span>
  if (item.type === 'flag') {
    return (
      <li className={styles.item} data-item={item.key}>
        <input id={id} type="checkbox" className={styles.check} checked={value === '1'} disabled={busy} onChange={(event) => { onChange(event.currentTarget.checked ? '1' : '0') }} />
        <label htmlFor={id} dir="auto">{named.label}</label>
        {fromInput}
      </li>
    )
  }
  if (item.type === 'hundredths') return <Hundredths shown={shown} label={named.label} busy={busy} labels={common.step} onChange={onChange} fromInput={fromInput} />
  if (item.type === 'color') {
    return (
      <li className={styles.item} data-item={item.key}>
        <span className={styles.well}>
          <input id={id} type="color" className={styles.color} value={value} disabled={busy} onChange={(event) => { onChange(event.currentTarget.value) }} />
        </span>
        <label htmlFor={id} dir="auto">{named.label}</label>
        {fromInput}
      </li>
    )
  }
  return (
    <li className={styles.item} data-item={item.key}>
      <label htmlFor={id} dir="auto">{named.label}</label>
      <span className={styles.choice}>
        <Select id={id} value={value} disabled={busy} onChange={(event) => { onChange(event.currentTarget.value) }}>
          {item.choices.map((choice) => <option key={choice} value={choice}>{named.choice(choice)}</option>)}
        </Select>
      </span>
      {fromInput}
    </li>
  )
}

function Hundredths({ shown, label, busy, labels, onChange, fromInput }: {
  readonly shown: ItemShown
  readonly label: string
  readonly busy: boolean
  readonly labels: { readonly increase: string; readonly decrease: string }
  readonly onChange: (value: string) => void
  readonly fromInput: ReactNode
}) {
  const id = useId()
  const { item, value } = shown
  const [text, setText] = useState<string | null>(null)
  const step = { scale: 100, step: item.step ?? 25, min: item.min ?? 0, max: item.max, start: Number(value) } as const
  const commit = (next: string): void => {
    const hundredths = hundredthsOf(next)
    setText(null)
    if (hundredths === null || hundredths === value) return
    const number = Number(hundredths)
    if ((item.min !== null && number < item.min) || (item.max !== null && number > item.max)) return
    onChange(hundredths)
  }
  return (
    <li className={styles.item} data-item={item.key}>
      <label htmlFor={id} dir="auto">{label}</label>
      <span className={styles.stepper}>
        <StepperInput id={id} dir="ltr" inputMode="decimal" value={text ?? hundredthsText(value)} step={step} labels={labels} disabled={busy}
          onStep={commit} onChange={(event) => { setText(event.currentTarget.value) }} onBlur={() => { if (text !== null) commit(text) }} />
      </span>
      {fromInput}
    </li>
  )
}
