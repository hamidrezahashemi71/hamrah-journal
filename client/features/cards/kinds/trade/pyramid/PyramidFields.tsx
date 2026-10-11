import { ticketNumber } from '../../../../../../shared/schemas/primitives.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { Field, Select, TextInput } from '../../../../../design/index.ts'
import { useDayCards } from '../../../dayCards.ts'
import { clockTime } from '../../../time.ts'
import { PYRAMID_WORDS } from './locale/index.ts'
import { legFor, pyramidOptions } from './pyramidChoice.ts'
import styles from './PyramidFields.module.css'

/**
 * **Which pyramid a `#trade` is a leg of, and which leg** (5L-B2; Addendum B §7) — the sync's proposal, his to correct.
 *
 * One select and one box (`scope-warden`'s cap). The select names a pyramid by a trade of the day on the same symbol
 * and side — or by this trade itself, when a deal filled it; the leg box appears once a pyramid is chosen. With nothing
 * to choose and nothing chosen, neither is drawn: a trade typed on an empty day keeps its form as short as it was.
 *
 * The values are strings the parent holds, so its draft keeps them (UX rule 4); what they become is `pyramidColumns`'.
 */
export function PyramidFields({ card, symbol, direction, pyramid, leg, onChange, legError }: {
  card: Pick<Card, 'id' | 'mt5_ticket' | 'pyramid_id'> | undefined
  symbol: string | null
  direction: string | null
  pyramid: string
  leg: string
  onChange: (pyramid: string, leg: string) => void
  legError?: string
}) {
  const words = useWords(PYRAMID_WORDS)
  const options = pyramidOptions(card, { symbol, direction }, useDayCards())
  if (options.length === 0 && pyramid === '') return null

  const labelOf = (option: (typeof options)[number]): string =>
    option.from === 'own' ? words.own : option.occurred_at === null ? words.kept(ticketNumber(option.value)) : words.other(clockTime(option.occurred_at))

  return (
    <>
      <Field label={words.pyramid} hint={words.pyramidHint}>
        {({ id, describedBy, invalid }) => (
          <Select
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            value={pyramid}
            data-pyramid
            onChange={(event) => {
              const chosen = event.target.value
              onChange(chosen, legFor(options.find((option) => option.value === chosen)))
            }}
          >
            <option value="">—</option>
            {options.map((option) => <option key={option.value} value={option.value}>{labelOf(option)}</option>)}
            {/* A value the draft holds that is no longer offered — the symbol was changed since — stays visible, never silently dropped. */}
            {pyramid !== '' && !options.some((option) => option.value === pyramid) && <option value={pyramid}>{words.kept(ticketNumber(pyramid))}</option>}
          </Select>
        )}
      </Field>
      {pyramid !== '' && (
        <Field label={words.leg} hint={words.legHint} {...(legError !== undefined ? { error: legError } : {})}>
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              inputMode="numeric"
              dir="ltr"
              value={leg}
              data-pyramid-leg
              onChange={(event) => { onChange(pyramid, event.target.value) }}
            />
          )}
        </Field>
      )}
    </>
  )
}

/** On the card: an add says which leg it is. A first leg — which every synced trade is until an add follows — says nothing. */
export function PyramidLine({ card }: { card: Pick<Card, 'leg_index'> }) {
  const words = useWords(PYRAMID_WORDS)
  if (card.leg_index === null || card.leg_index < 2) return null
  return <p className={styles.line} data-pyramid-line dir="auto">{words.line(String(card.leg_index))}</p>
}
