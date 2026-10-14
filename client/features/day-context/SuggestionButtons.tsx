import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button } from '../../design/index.ts'
import { weightOf } from '../live-guard/settings/guardSettingsText.ts'
import { readSuggestions } from './api.ts'
import { DAY_CONTEXT_WORDS } from './locale/index.ts'
import { suggestionsToOffer, type SuggestionBox } from './suggestionsToOffer.ts'

/**
 * **«پیشنهاد از آمار» beside his v1 weights** (CTX-1 item 6, D-563) — shown only for a bucket his own trades have
 * answered (20 or more in it and in "with"). **A press fills the box and nothing else**: the weight is saved by the
 * form's own save, by him, or not at all. Nothing here writes; a failed read offers nothing.
 */
export function SuggestionButtons({ accountId, onFill }: { accountId: string; onFill: (box: SuggestionBox, text: string) => void }) {
  const words = useWords(DAY_CONTEXT_WORDS).suggestion
  const suggestions = useResource((signal) => readSuggestions(accountId, signal), [accountId])
  const offers = suggestionsToOffer(suggestions.data)
  if (offers.length === 0) return null
  return (
    <p data-context-suggestions>
      {offers.map(({ box, bucket, bp, n }) => (
        <Button key={box} size="sm" variant="ghost" type="button" data-context-suggestion={box} onClick={() => { onFill(box, weightOf(bp)) }}>
          {words.offer(words.bucket[bucket], weightOf(bp), String(n))}
        </Button>
      ))}
    </p>
  )
}
