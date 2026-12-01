/**
 * **Nesting's door** (C11): what another feature may use of it — a card made under another from that card (UX-12 item 7):
 * the page opens the form, the form's save says where it went, and a refused one says why. Leaves only: the day's list
 * (`AttachLayer`) is the cards' own and imports them, so it is never reached from here.
 */
export { throwIfNotUnder } from './refusals.ts'
export { ATTACH_WORDS } from './locale/index.ts'
export { ComposeUnderContext, type ComposeUnder } from './under.ts'
