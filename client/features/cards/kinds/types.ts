import type { CardKindDefinition } from '../../../../shared/card-kinds/types.ts'
import type { LocalePair } from '../../../app/locale/useWords.ts'
import type { DayLimitCheck } from '../../../../shared/day-limit.ts'
import type { Thresholds } from '../../../../shared/position-checks.ts'
import type { CardImage } from '../../../../shared/schemas/card-image.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import type { OutsideTerms } from '../../../../shared/plan-outside/terms.ts'
import type { CardOutsideInput } from '../../../../shared/schemas/card-outside.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import type { CardTextInput } from '../../../../shared/schemas/card-autosave.ts'
import type { UpdateCardInput } from '../../../../shared/schemas/card-input.ts'
import type { CardFold, CardMarks, KindChip } from '../../../design/index.ts'
import type { RowSlots } from './rowSlots.ts'
import type { KindWords } from './words.ts'
import type { CardSummaryProps } from '../fold/CardSummary.tsx'

/**
 * What every card View is handed. One shape for all four kinds, so the list can render any of
 * them without knowing which it has.
 */
export interface CardViewProps {
  card: Card
  /** The kind's own definition, from the shared registry — hashtag, label, accent. */
  definition: CardKindDefinition
  /** The kind as its header draws it — id, name in the language in force, accent (UX-11 item 5): never the hashtag. */
  chip: KindChip
  /** The account's balance after this card, for kinds that move it. Null for kinds that do not. */
  balanceAfterMinor: number | null
  currency: string
  /**
   * The instruments table, for the kinds that show a position back.
   *
   * Threaded like `images` and for the same reason: `439412` is 4394.12 at gold's scale and
   * 4.39412 at a five-decimal pair's, so a stored price cannot be **read** without its instrument
   * any more than it can be written without one (D-088). The list is passed rather than a resolved
   * row, so the View looks up its own card's symbol — which keeps `CardList` from reading a
   * kind-conditional column it has no business knowing about.
   *
   * Kinds that carry no position ignore it, exactly as three of the five ignore `images`.
   */
  instruments: readonly Instrument[]
  /**
   * The row's edit/delete controls, built once by the list. Each View drops it into its own
   * `CardShell` — the same reason the shell itself is composed per kind rather than centrally
   * (D-040): where the controls go is the kind's business, what they do is not.
   */
  actions?: React.ReactNode
  /**
   * The instant's date, present only when it differs from the day this row is filed under.
   * Threaded like `actions`: computed once by the list, placed by the kind.
   */
  dateNote?: string
  /**
   * The card's screenshots, or absent when it has none — or when its kind does not carry them
   * at all. Threaded the same way, for the same reason: whether a kind has images is
   * `definition.hasImages`, and the list is the one place on this side that reads it (D-051).
   */
  media?: React.ReactNode
  /**
   * **How a plan closed** (day 23B-5, D-359) — built by the list from the day's closures, placed by the kind under its
   * position. Only a plan is ever closed, so only its view places it; the list still names no kind.
   */
  closure?: React.ReactNode
  /**
   * **A press about how an open plan ends, in its body** (GREEN-3 B: «از دست رفت») — built by the list for an open plan,
   * placed by the kind under its position. In the body, not the header: the header's actions keep Delete in one corner
   * on every card (D-362), and a fourth extra action there wrapped it.
   */
  offer?: React.ReactNode
  /**
   * **«ساخت #plan» on a saved answer** (PLAN-3, D-839) — built by the list for a card the day read says offers a scenario
   * or zones (`plan_offers`), placed by the kind under its text. Data decides which cards have one; the list names no kind.
   */
  draw?: React.ReactNode
  /**
   * Whether the row is folded and what stays when it is (14c) — built by the list, handed straight to `CardShell`.
   * Threaded like `actions`: the View places it and never reads it.
   */
  fold?: CardFold | undefined
  /** His ★, his tags' chips and the «…» menu (FIELD-1D) — built by the list, handed straight to `CardShell`, like `fold`. */
  marks?: CardMarks | undefined
  /** **An open card's order known to be in MetaTrader** (UX-11 item 16, D-1065) — `CardList`'s reading; a #plan breathes on it. */
  order?: 'live' | 'none' | undefined
  /**
   * **What a #live was born from** (LIVE-1) — built by the list from the day read's `live_events`, placed by the kind under
   * its text. Data decides which cards have one, as `draw`; the list names no kind.
   */
  event?: React.ReactNode
  /** **«پیش‌نویس»** on a card the journal made and he has not touched (P5) — built by the list, placed in the header's meta. */
  draft?: React.ReactNode
  /**
   * **Holden's five context questions on an open trade** (SMB7-B) — built by the list, never on a mechanical row, placed
   * by the kind under its card. The part itself reads the registry's `contextAsk`, so the list names no kind.
   */
  ask?: React.ReactNode
}

/**
 * The columns a kind's own schema declares — everything about a card except the ones every card
 * has. Derived from `UpdateCardInput`, so a column added for a fifth kind appears here with no
 * edit: the row schema stays the single source of truth (D-015).
 *
 * `kind` is absent because a card does not change kind, and `sort_index` because position is the
 * server's to assign (D-027).
 */
export type CardPayload = Omit<UpdateCardInput, 'day' | 'kind' | 'occurred_at'> & { readonly signal_id?: string; readonly outside?: CardOutsideInput } // a create's only (UX-11 item 29, SCAN-2)

/** A kind's own columns, plus the two every card has. What a form sends. */
export type CardWriteInput = CardPayload & { day: string; occurred_at: string; expected?: CardTextInput } // the #note editor's save names the text it read (S1)

/**
 * Attach the staged screenshots to a card that now exists.
 *
 * The frame builds this and the *caller* runs it, because the two halves of a save belong to
 * different owners: only the frame knows what is in the strip, and only the caller knows when it
 * is safe to close the dialog. An upload needs a card id, and on a create there is no id until
 * the row is written — so this runs between the save and the close, and a failure leaves the
 * dialog open with everything still on screen (UX rule 4).
 *
 * It resolves immediately for a kind whose `hasImages` is false; the caller never asks.
 *
 * `revision` is the one the card save answered with (null when it changed no column): the uploads and removals send
 * it, so the whole save is one line of the card's history (FIELD-1E, Q2, D-604).
 */
export type AttachImages = (cardId: string, revision: number | null) => Promise<void>

/**
 * What every card Form is handed — the writing counterpart of `CardViewProps`.
 *
 * A Form owns its kind's columns completely: it seeds them from `card`, validates them against
 * `definition.schema`, and builds the payload. Nothing outside the kind's own folder assembles
 * card columns, which is how the third "which kind?" question of a create flow gets answered
 * without a `switch` (D-046).
 */
/**
 * Starting values for a **new** card, taken from another one — a trade recorded from a plan
 * (`record.ts`). Only the columns being carried are present; everything else opens as it would on
 * any new card.
 */
/**
 * A new card's opening values — and, for a #plan made from a shadow signal, that signal (UX-11 item 29, D-1052): not a
 * column, sent with the create once as its `signal_plans` link; `outside`, a plan block's marker, likewise (SCAN-2, D-1262); `outsideTerms`, the form's alone, never sent.
 */
export type CardSeed = Partial<Card> & { readonly signal_id?: string; readonly outside?: CardOutsideInput; readonly outsideTerms?: OutsideTerms }

export interface CardFormProps {
  /** The card being edited, or undefined when creating. Seeds every field. */
  card: Card | undefined
  /**
   * Values a new card opens with instead of blanks — the plan's numbers when recording the trade.
   * Ignored when `card` is set, and by every kind whose form has no field for them. It is data, not
   * a mode: a seeded form is an ordinary new card whose boxes are already filled in.
   */
  seed?: CardSeed
  /** The journal day the form opens on: the card's own, or the selected day tab. */
  day: string
  definition: CardKindDefinition
  /**
   * The images the card already has — passed straight through to `CardFormFrame`, which is the
   * only thing that looks at them. A Form neither reads nor renders them: whether a kind has
   * images at all is `definition.hasImages`, and the frame owns that gate (D-051).
   */
  images?: readonly CardImage[]
  /**
   * The instruments a position can be priced against. See `CardViewProps.instruments`; on the
   * write side the form additionally cannot turn `4394.12` into an integer without `price_scale`.
   */
  instruments: readonly Instrument[]
  /**
   * The account's derived balance **now** — the denominator a new card's risk percentage is
   * measured against.
   *
   * An existing card ignores it in favour of its own `balance_at_plan_minor`, which is the whole
   * reason that column exists (Part 3 §14): a plan made at $10,000 risking 1% must not read 0.83%
   * once the account reaches $12,000. `usePositionForm` picks between the two, so no kind's form
   * has to remember the rule.
   *
   * **`null` means the balance is not known yet**, which is not the same as zero — a prop account
   * can really be at zero. The risk form says so rather than sizing against it.
   */
  balanceMinor: number | null
  /** For the read-out, which prints money beside the figures it derives. */
  currency: string
  /**
   * The account's two rules (D-138), read by the forms that show a position and ignored by the rest —
   * exactly as `instruments` is. What they say is advice or a mark, never a refusal (D-140).
   */
  thresholds: Thresholds
  /**
   * What the account already carries (14) — for the plan form's lines at the decision moment, ignored by every
   * other kind. Absent where nobody supplied it, which is silence, never a guessed figure.
   */
  exposure?: Exposure
  /**
   * Where this form's draft is stored, built by the dialog and passed straight through to
   * `CardFormFrame` — a `Form` neither reads nor writes it. Threaded like `images`, for the same
   * reason: the frame owns the machinery, the kind owns only its own fields.
   */
  draftKey: string
  /**
   * The one box the form opens on (PLAN-2 item 2: the send dialog's «اصلاح» names the field its row is about). A form
   * without that box ignores it, as a kind with no position ignores `instruments`; absent, the form's own first box.
   */
  focus?: FieldFocus
  onSubmit: (input: CardWriteInput, attachImages: AttachImages) => Promise<void>
  onCancel: () => void
}

export type CardRowUiProps = CardFormProps & { readonly slots: RowSlots }

/** A box a form can open on — named by what it holds, never by which kind's form holds it. */
export type FieldFocus = 'symbol' | 'direction' | 'entry' | 'stop' | 'target' | 'risk' | 'volume'

/**
 * **What is already at stake when a plan is written** (14, D-204, D-205). Advice only: read by the plan form's
 * lines and by nothing that builds a payload, so an unloaded list can cost a sentence and never a save.
 */
export interface Exposure {
  /** The plans still open, account-wide — `null` until they load. Summed against `balanceMinor`, the balance now. */
  readonly openPlans: readonly Card[] | null
  /**
   * Today's realised loss against the daily limit — `null` when there is nothing to say, and always `null` unless
   * the form writes in today: the limit is about the day he is trading, not a day being back-filled.
   */
  readonly todayLimit: DayLimitCheck | null
}

/**
 * What a kind registers on the client. A missing half — or missing words — is a compile error, and a
 * guard test proves both components are really components.
 */
export type CardKindUi = CardKindUiCommon & (
  /** He writes it: the picker, its digit, the form, and an edit. `Slides`: a new card asked one slide at a time, over the same form (FAST-PLAN-1, D-1213). `Row`: one saved from a row, with no form opened (SCAN-2, D-1271). */
  | { entry: 'form'; Form: (props: CardFormProps) => React.ReactNode; Slides?: (props: CardFormProps) => React.ReactNode; Row?: (props: CardRowUiProps) => React.ReactNode }
  /** Written by a sync only (23B-4); since 23B-5 its form edits his text and images, never the broker's facts (D-360). */
  | { entry: 'sync-only'; Form: (props: CardFormProps) => React.ReactNode }
  /** Made by the journal from his edit (`#live`, LIVE-1): no picker, no digit; its form edits his text and images only. */
  | { entry: 'automatic'; Form: (props: CardFormProps) => React.ReactNode }
)

interface CardKindUiCommon {
  View: (props: CardViewProps) => React.ReactNode
  /**
   * **The line a folded card keeps** (14c §3) — a per-kind answer to "what is this card?", chosen here rather than
   * by a `switch` anywhere else. Usually one of `fold/CardSummary.tsx`'s shapes.
   */
  Summary: (props: CardSummaryProps) => React.ReactNode
  words: LocalePair<KindWords>
}
