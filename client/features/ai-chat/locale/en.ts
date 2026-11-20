import type { AiClosedReason } from '../../../../shared/ai/gate.ts'
import type { AiRefusal } from '../../../../shared/ai/wire.ts'
import type { AiGate } from '../../../../shared/schemas/ai-thread.ts'

/**
 * «گفت‌وگو» — Claude beside the day (AI-1A), its key under «اتصال‌ها» since UX-6B (D-820, D-851) — `FARSI_COPY_REVIEW.md`
 * §91, PROPOSED.
 * Calm on purpose: no colour that hurries, nothing that counts down. Figures are Latin (UX rule 5).
 */
const reasons: Readonly<Record<AiClosedReason | Exclude<AiRefusal, AiClosedReason> | 'KEY' | 'CREDIT' | 'OTHER', string>> = {
  SIM: 'Off in the simulator',
  NO_KEY: 'No API key — Settings → Connections',
  KEY_EXPIRED: 'The key has expired — enter a new one in Settings → Connections',
  POSITION: 'Position open — the conversation is off until it closes',
  BUDGET: 'Today’s budget is spent',
  NO_WINDOW: 'No allowed trading hours are set — the morning conversation needs them',
  OUTSIDE_GATES: 'Closed now — open before the allowed hours, for 10 minutes after a price alert on a plan, and after «End of day»',
  BUSY: 'The previous answer is still on its way',
  NO_DAY: 'The broker’s day is not measured yet',
  KEY: 'Key invalid or expired',
  CREDIT: 'API credit is spent',
  OTHER: 'No answer came — send it again',
  UNKNOWN_REF: 'An id in the message names no card in this account — nothing was sent',
}

const en = {
  title: 'Conversation',
  /** The floating button's name and tooltip (UX-7 item 5, §101); its face is the title. */
  open: 'Open the conversation',
  /** The meter in the header: tokens used of the day’s budget. */
  meter: (used: string, budget: string): string => `${used} / ${budget}`,
  meterLabel: 'Tokens used today of the daily budget',
  gates: { MORNING: 'Morning', ALERT: 'Alert — one yes/no question', EVENING: 'Evening', ANY: 'Open' } satisfies Readonly<Record<AiGate, string>>,
  reasons,
  /** NOTE-1B (§120): a `#N-7K3QM` in his message that names no card of this account — the send held, his text kept. */
  unknownRefs: (refs: string): string => `No card in this account has ${refs} — nothing was sent. Check the id in the card’s «…».`,
  /** From 7 days out: «the key expires in 7 days». */
  expires: (days: number): string => (days === 0 ? 'The key expires today' : `The key expires in ${String(days)} ${days === 1 ? 'day' : 'days'}`),
  empty: 'Ask about today. Only today is sent.',
  placeholder: 'A question about today… (Ctrl+V a screenshot, Ctrl+Enter to send)',
  send: 'Send',
  sending: 'Answering…',
  images: (count: number): string => `${String(count)} ${count === 1 ? 'image' : 'images'}`,
  removeImage: 'Remove this image',
  failed: 'Unfinished',
  saveAnalysis: 'Save as an analysis',
  makePlan: 'Make a plan',
  /** The plan's body, from the scenario: its two lines. */
  trigger: 'Trigger',
  invalidation: 'Invalidation',
  saved: 'Saved',
  saveError: 'Not saved.',
  imageTooLarge: 'An image larger than 5 MB is not sent.',
  imageType: 'Only PNG, JPEG, WebP or GIF.',
  tooMany: 'At most 4 images.',
  loadError: 'The conversation was not read.',
  restart: 'The journal’s server is older than this page — restart the journal',
  morning: {
    button: 'Morning card',
    making: 'Writing the morning card…',
    question: (symbol: string): string => `Morning card — ${symbol}`,
    sources: {
      PREV_DAY_HIGH: 'Yesterday’s high',
      PREV_DAY_LOW: 'Yesterday’s low',
      SESSION_HIGH: 'Today’s high so far',
      SESSION_LOW: 'Today’s low so far',
      TESTED_HIGH: 'Tested high on H1',
      TESTED_LOW: 'Tested low on H1',
    },
    atMostTwo: 'Confirm at most two zones.',
    refusedCard: 'Not saved: a figure was not in the bars',
    made: 'The morning card is in the day.',
    reasons: {
      NOT_MORNING: 'The morning card is written only before the allowed hours',
      NO_LOGIN: 'No MetaTrader login with a measured clock — no bars to read',
      NO_SYMBOL: 'No symbol to write it for — record a plan or a trade first',
      NO_BARS: (at: string | null): string => (at === null ? 'MetaTrader’s bars could not be read' : `MetaTrader’s bars could not be read (day ${at})`),
      BUDGET_SHORT: 'Today’s budget is too small for the morning card',
      INVENTED: (figure: string | null): string => `Morning card refused: ${figure ?? '?'} is not in the bars`,
      UNREADABLE: 'Morning card refused: the answer was not in the card’s shape',
      NO_SOURCE: 'No «Claude» source to sign the card with',
    },
  },
  /** AI-1C: the evening draft of the day review. */
  evening: {
    button: 'Review draft',
    making: 'Writing the review draft…',
    question: 'Review draft',
    made: 'The review draft is ready — in the day review form.',
    inForm: 'Edit and save it in «Day review».',
    refusedDraft: 'Draft refused',
    best: 'Best thing today',
    mistake: 'Biggest mistake',
    tomorrow: 'One thing for tomorrow',
    reasons: {
      NOT_ENDED: 'The review draft is written only after «End the day»',
      NOT_EVENING: 'An alert window is open — the draft comes after it',
      NO_CARDS: 'Today has no card to review',
      BUDGET_SHORT: 'Today’s budget is too small for the review draft',
      INVENTED: (figure: string | null): string => `Draft refused: ${figure ?? '?'} is not in the day’s export`,
      REFS: 'Draft refused: it named a trade or plan that is not today’s',
      UNREADABLE: 'Draft refused: the answer was not in the draft’s shape',
    },
  },
  settings: {
    title: 'Conversation (Claude)',
    /** UX-6B: the key's own block in Settings → «اتصال‌ها» — §95, APPROVED 2026-10-29. */
    keyTitle: 'Claude key',
    intro: 'Claude is asked only from the server, with today’s journal. The key is one for the whole journal.',
    key: 'API key (from the Console)',
    keyHint: 'Enter it here only. A key pasted anywhere else counts as burned.',
    keySet: (last4: string, expires: string): string => `Saved — …${last4}, expires ${expires}`,
    keyNone: 'No key yet.',
    /** UX-7 item 1 (§101): «کلید جدید», as the tokens' «توکن جدید» — the key itself is never shown (D-795). */
    replace: 'New key',
    expiresOn: 'Expires on (from the Console)',
    keySave: 'Save key',
    keySaved: 'Key saved.',
    keyFormat: 'The key’s format is wrong — it starts with sk-ant-',
    keyDate: 'The expiry date is required',
    keySecrets: 'Saving to secrets failed',
    keyServer: (code: number | null): string => (code === null ? 'The server did not answer' : `The server did not answer (code ${String(code)})`),
    model: 'Model',
    budget: 'Daily budget (tokens)',
    gates: 'Time gates: morning, alert, evening',
    gatesHint: 'Off: any time no position is open.',
    saveError: 'Not saved.',
    loadError: 'The conversation’s settings were not read.',
  },
}

export default en
