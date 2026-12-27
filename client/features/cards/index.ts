/** The cards' types another feature may name — a form's seed (a new card opened with its boxes filled). */
export type { CardSeed } from './kinds/types.ts'
/** A new card on one row, as the page hands it to a module (SCAN-2, D-1271): the type alone, never the form. */
export type { CardRow, CardRowProps } from './rowForm.ts'
/** A new draft's percent on a symbol, and its «پیش‌فرض نماد» — the calculator's as the plan form's (RISK-FRAME-1, D-1207). */
export { riskDefaultOf } from './risk/defaultRisk.ts'
export { RiskDefaultNote } from './risk/RiskNotices.tsx'
/** The cards that settle a card of the day on screen (UX-2) — a #plan's trade line reads its trade's (UX-11 item 17, D-1065). */
export { useSettlingCards } from './settlements/settlements.ts'
/** The clock a card shows, read off its own stamp — for a feature that names a card by its time (DAY-PIN-1). */
export { clockTime } from './time.ts'
/** Hundredths of R as the trade card prints them — for «آمار»'s chart pointer (UX-13 item 5, D-1154). */
export { signedR } from './kinds/trade/outcome/excursionText.ts'
/** What on a card has a press of its own — and so a menu of its own (UX-12 item 7). */
export { OWN_CLICK_SELECTOR } from './cardClick.ts'
/** A plan's three price marks, «E · SL · TP» — the folded card's and «پنل پلن‌ها»'s, one set (UX-12 item 10; PANEL-2). */
export { PLAN_PRICE_WORDS } from './kinds/plan/prices/locale/index.ts'
/** The orders a plan is typed into MetaTrader as, and a half's name — «پنل پلن‌ها» offers what the card's strips do (PLAN-PARTS-2, D-1246). */
export { ordersOfPlan } from './kinds/plan/parts/halves.ts'
export { PLAN_PARTS_WORDS } from './kinds/plan/parts/locale/index.ts'
/** A duration in his words — «12 s», «3 min 5 s» — and those words: the stop lines' (UX-8), «سطوح»'s «… پیش» too (CHART-1). */
export { durationText } from './kinds/trade/stops/stopLines.ts'
export { STOP_WORDS } from './kinds/trade/stops/locale/index.ts'
/** The day read's cards and its stored stop and target moves — the last change from MetaTrader reads them (GUARD-BOX-1 C5, D-1143). */
export { useDayCards } from './dayCards.ts'
export { useDayLevelMoves } from './kinds/trade/stops/levelMoves.ts'
/** A stamp's clock to the second, as written — «آخرین خواندن از متاتریدر»'s time (D-1143). */
export { clockTimeSeconds } from './time.ts'
/** A kind's name on screen, in the language in force — «جست‌وجو»'s group headings, never a `switch` (SEARCH-1, D-1177). */
export { useKindName } from './kinds/names.ts'
/** The undo strip's look and its fifteen seconds — a detach's and a move's, one strip with the deletion's (`UndoStrip`, FEED-MOVE-1, D-1184). */
export { DELETE_WINDOW_MS } from './deletion/deletionWindow.ts'
export { default as undoStripStyles } from './deletion/UndoDeleteStrip.module.css'
/** Ctrl+K by the key's place (SEARCH-1 D7, D-1177) — read where the search page is opened from. */
export { isSearchChord, SEARCH_CHORD_KEYS } from './keymap.ts'
/** Whose a key or a paste on the page is — the keyboard map's own two questions; and the broker's clock now, as a new plan reads it (SCAN-2, D-1267). */
export { isTypingIn, ownsKeys } from './keymap.ts'
export { brokerNowOf } from './kinds/plan/fast/quickTimes.ts'
/** Whether a slot holds this very block's own draft — asked before a pasted plan's form opens (SCAN-2, D-1267). */
export { keepsBlockDraft } from './kinds/plan/outside/keptDraft.ts'
/** «پلن سریع»'s way in, as the day's page builds it (FAST-PLAN-1, D-1213): the bar's icon, the slides' draft slot, and the account's one symbol. */
export type { FastWayIn } from './FastWayInButton.tsx'
export { draftKey, draftSlot, FAST_SLOT } from './draft.ts'
export { forgetDraft } from './useCardDraft.ts'
export { soleSymbol } from './risk/symbol.ts'
