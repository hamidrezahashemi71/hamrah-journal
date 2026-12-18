import { WRITABLE_KIND_LIST } from '../../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'

/**
 * The keyboard map, as pure data and pure predicates. UX rule 2.
 *
 * **The digits come from the registry, not from a list written here.**
 *
 * ARCHITECTURE.md §3's recipe used to say *"add the kind to the keyboard-shortcut map (`5`)"* —
 * one more of the eight places a fifth kind has to be remembered, and one that fails silently when
 * it is forgotten: the kind is simply unreachable by keyboard and nothing says why. Deriving the
 * digit from the kind's position in `CARD_KIND_LIST` deletes that step. The fifth kind gets `5`
 * the moment it is registered, and day 9 ends with the recipe shorter than it started.
 *
 * Everything here is a value or a pure function, so the whole map is tested without a DOM, a
 * browser or a component (D-034). What is impure — listening, focusing — lives in
 * `useCardKeymap.ts` at the edge.
 */

/**
 * Only the first nine kinds get a digit, and `0` is not one of them.
 *
 * A tenth kind would need `10`, which is not a keypress. Better to have no shortcut than one that
 * cannot be typed — `digitForKind` returns null and `NewCardBar` simply renders no hint, which is
 * honest. A test pins this rather than leaving it to be discovered.
 */
const MAX_DIGIT_SHORTCUTS = 9

/** The key that starts a new card: focus moves to the picker, where the digits are shown. */
export const NEW_CARD_KEY = 'n'

/**
 * The key that opens the scratch calculator (Part 4 §18). Unlike `N` and the digits it needs **no day
 * selected** — the calculator writes nothing, so there is nowhere it has to be written to.
 *
 * An in-app key only: a global OS hotkey needs the desktop shell D-006 deferred.
 */
export const CALCULATOR_KEY = 'c'

/** The fast plan's key as its tooltip says it (FAST-PLAN-1, D-1213) — a key's own Latin name, as `SEARCH_CHORD_KEYS` is. */
export const FAST_PLAN_KEY_CAP = 'F'

/** `'1' -> 'ANALYSIS'`, in registry order. */
export const KIND_FOR_DIGIT: ReadonlyMap<string, CardKindId> = new Map(
  WRITABLE_KIND_LIST.slice(0, MAX_DIGIT_SHORTCUTS).map((kind, index) => [String(index + 1), kind.id]),
)

/** The same map read the other way, for the hint each picker button renders. */
const DIGIT_FOR_KIND: ReadonlyMap<CardKindId, string> = new Map(
  [...KIND_FOR_DIGIT].map(([digit, id]) => [id, digit]),
)

/** The kind a digit opens, or null if that key is not a shortcut. */
export function kindForDigit(key: string): CardKindId | null {
  return KIND_FOR_DIGIT.get(key) ?? null
}

/** The digit that opens a kind, or null if it is past the ninth. */
export function digitForKind(id: CardKindId): string | null {
  return DIGIT_FOR_KIND.get(id) ?? null
}

/**
 * Just enough of an element to decide whether someone is typing into it.
 *
 * Structural rather than `HTMLElement`, so the test describes the cases as plain objects and needs
 * no DOM — the same reason the ordering rules live in `staged.ts` rather than in the hook.
 */
export interface FocusedElement {
  readonly tagName: string
  readonly isContentEditable?: boolean
}

const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

/**
 * Whether a keystroke is going into a text field — in which case a bare letter or digit belongs to
 * the field, not to the app.
 *
 * This is the difference between a keyboard map and a keyboard trap. He writes Farsi prose
 * containing digits into the body textarea; if `3` opened a Result card from there, the feature
 * that makes the journal fast would make it unusable.
 */
export function isTypingIn(element: FocusedElement | null | undefined): boolean {
  if (element === null || element === undefined) return false
  if (element.isContentEditable === true) return true
  return TYPING_TAGS.has(element.tagName.toUpperCase())
}

/**
 * **A part of the page that answers its own keys** (SMB7-B) — a #trade's five context questions, whose 1 / 2 / 3 are his
 * answers, whose arrows step back and forth and whose Esc is its own. Marked with this attribute; while the focus is
 * inside one the map stands aside, so a 1 never opens an #analysis behind an answer — and everywhere else it keeps its
 * meaning.
 */
export const OWN_KEYS_ATTRIBUTE = 'data-own-keys'

/** Just enough of an element to ask whether it sits inside such a part. Structural, as `FocusedElement` is. */
export interface KeyHolder {
  readonly closest?: (selector: string) => unknown
}

export function ownsKeys(element: KeyHolder | null | undefined): boolean {
  return (element?.closest?.(`[${OWN_KEYS_ATTRIBUTE}]`) ?? null) !== null
}

/** The parts of a keyboard event these predicates read. Structural, again, so tests need no DOM. */
export interface KeyChord {
  readonly key: string
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly altKey: boolean
  readonly shiftKey: boolean
}

/**
 * A bare keystroke — no Ctrl, Alt or Meta.
 *
 * Shift is deliberately *not* tested: he may have caps on, or be coming out of a Farsi layout, and
 * `Shift+N` is still plainly an `N`. The other three are not ours to take — `Ctrl+1` switches
 * browser tabs and `Alt+…` opens menus, and a journal that swallowed those would be a worse citizen
 * of the machine than the Telegram window it is replacing. Two chords are ours, each named: the save (`isSaveChord`) and
 * the search (`isSearchChord`, D-1177).
 */
export function isBareKey(event: KeyChord): boolean {
  return !event.ctrlKey && !event.metaKey && !event.altKey
}

/**
 * **The save chord, as data** (UX rule 2; DS S3; UX-12 item 1, D-1091): `Enter` with `Ctrl`, or with `Cmd` on a Mac.
 *
 * Both accelerators, because this is the one chord in the app a person arrives with muscle memory
 * for, and it is the same gesture under either name.
 */
export const SAVE_CHORD = { key: 'Enter', held: ['ctrlKey', 'metaKey'] } as const satisfies { key: string; held: readonly (keyof KeyChord)[] }

/** `Ctrl+Enter` / `Cmd+Enter` — save. */
export function isSaveChord(event: KeyChord): boolean {
  return event.key === SAVE_CHORD.key && SAVE_CHORD.held.some((modifier) => event[modifier])
}

/** A chord read by the key's PLACE on the keyboard (`code`), not the letter it types. */
export interface PlacedChord extends KeyChord {
  readonly code: string
}

/**
 * **`Ctrl+K` / `Cmd+K` — the search** (SEARCH-1 D7, D-1177): the physical K (`code` `KeyK`) with Ctrl or Cmd, and
 * neither Alt nor Shift. By `code`, because on his Farsi layout the same key's `key` is «ن». The owner's own brief names
 * it, so it amends D-918's "Ctrl+K is the browser's" for this one chord; every other chord stays not ours (`isBareKey`).
 */
export function isSearchChord(event: PlacedChord): boolean {
  return event.code === 'KeyK' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey
}

/**
 * **`F` — «پلن سریع»** (FAST-PLAN-1, D-1213): the physical F, alone. By `code`, for the search's reason: on his Farsi layout the same
 * key types «ب», and a way in meant to be fast must not depend on the layout he last typed in.
 */
export function isFastPlanKey(event: PlacedChord): boolean {
  return event.code === 'KeyF' && isBareKey(event)
}

/**
 * **The search's chord as its key caps say it** (D-1177) — the keys' own Latin names, drawn in a `<kbd>` as the new-card
 * bar draws its digit: the same in both languages because it is the keyboard's, never a word of a locale pair
 * (`parity.test.ts` refuses an English word in a Farsi file, and a key is not one). Beside the rule it names.
 */
export const SEARCH_CHORD_KEYS = 'Ctrl+K'

/**
 * **Whether a save chord that reached the window saves the card form** (UX-12 item 1, D-1091). The form answers the chord
 * itself while the caret is inside it (`taken`: it already did); this is the chord pressed with the focus elsewhere in
 * the form's dialog — after a click on its ground or its header, the focus sits on the page's body. A held key repeating
 * is one save (D-135), and a dialog stacked over the form's — the discard question, a picture — keeps its own keys.
 */
export function chordSaves(press: { readonly chord: KeyChord; readonly taken: boolean; readonly repeat: boolean; readonly ownIsTopmost: boolean }): boolean {
  return isSaveChord(press.chord) && !press.taken && !press.repeat && press.ownIsTopmost
}

/**
 * **← / → move one day** (WRAP-1 item 7; the owner's ruling in 5L-D's plan: they follow the day tabs on screen). The
 * key that points at the newer day moves forward: → in an English layout, ← in Farsi, where the tabs run right to
 * left — the same way the tab strip's own arrows already move (`DayTabs`). Any other key: null.
 */
export function dayStepOf(key: string, direction: 'ltr' | 'rtl'): 1 | -1 | null {
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return null
  const towardsEnd = (key === 'ArrowRight') === (direction === 'ltr')
  return towardsEnd ? 1 : -1
}
