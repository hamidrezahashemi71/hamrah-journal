import { COPY_ORIGIN_COLUMNS } from '../../shared/schemas/card-authorship.ts'
import { NESTING_COLUMNS, SYNC_ONLY_STOP_COLUMNS } from '../../shared/schemas/card-input.ts'
import { EXCURSION_COLUMNS } from '../../shared/schemas/excursion-facts.ts'
import { EXIT_FACT_COLUMNS } from '../../shared/schemas/exit-facts.ts'
import { FEED_PLACE_COLUMNS } from '../../shared/schemas/feed-place.ts'
import { MISSED_COLUMNS } from '../../shared/schemas/missed-facts.ts'
import { PLAN_WRITE_ONCE_COLUMNS } from '../../shared/schemas/plan-rules.ts'

/**
 * **What `updateCard`'s UPDATE never writes** — moved whole out of `cards.ts`, at its ceiling, by FEED-MOVE-1's item 00.
 *
 * Four columns are excluded, and `balance_at_plan_minor` is the one worth explaining. It is the
 * derived balance frozen at the moment the card was created (Part 3 §14), and "written once" was
 * previously guaranteed only by `UpdateCardInputSchema` omitting it at the HTTP boundary —
 * `data-integrity-reviewer` pointed out that a future caller building a patch by hand would not be
 * stopped by anything down here. Leaving it out of the SET makes the guarantee a property of the
 * data layer instead of a property of who calls it.
 *
 * `from_plan_card_id` is out for the same reason, from 11c′ — and `settles_card_id`, its result→trade twin, from
 * 0014 (23B-1c) — the link is written once, when the trade is recorded, and a patch built by hand must not re-point it at another plan — or
 * at another account's, which is the check `createCard` makes and an UPDATE would skip. Only the DDL's
 * `ON DELETE SET NULL` clears it — which, since the soft delete (D-218), happens only with the account.
 *
 * `deleted_at` is out since 14e (D-218): only `deleted-cards.ts` marks and clears it, and a patch cannot do either.
 *
 * `copied_from_account` and `copied_from_day` are out since 0025 (D-468): the paste writes them once.
 *
 * `scenario_group_id` is out since 0030 (PLAN-1): only `scenario-groups.ts` writes it, with the sibling's in one transaction.
 *
 * `starred` (0036, D-594) and `show_on_chart` (0065, D-961) are out: only `card-star.ts` and `plan-chart.ts` write them; `day_tack` (0087, D-1117): `card-tack.ts`, and the clears of a day move (`updateCard`) and of a restore; `ref` (0067, D-975): `createCard` only; `triggered_at` (0068, D-978): `plan-trigger.ts` only.
 *
 * `moved_to_at`, `moved_to_index` (0091, D-1179) are out: only `card-feed-place.ts` writes them, and lets them go when his edit gives the card another time or day (`updateCard`).
 *
 * `missed_at`, `hypo_outcome`, `hypo_at` are out since 0043 (GREEN-3): only `plan-missed.ts` writes them.
 *
 * `kind` is out as well, since 11c′ (D-112). It used to stay in "because the DDL allows it; nothing in
 * the app offers it" — which is exactly the caller-property argument above. `data-integrity-reviewer`
 * showed what it cost once links exist: a plan patched to TRADE or NOTE left its recorded trades
 * pointing at a non-plan, dropped out of the open-plans list, and made `takeBackup` throw on every
 * run after. A card is the kind it was written as.
 */
export const NEVER_UPDATED: readonly string[] = ['id', 'kind', 'account_id', 'created_at', 'balance_at_plan_minor', 'from_plan_card_id', 'settles_card_id', 'deleted_at', 'mt5_ticket', 'plan_source', 'commission_minor', 'swap_minor', 'mt5_broker_time', 'mt5_position_ticket', 'scenario_group_id', ...SYNC_ONLY_STOP_COLUMNS, ...EXIT_FACT_COLUMNS, ...COPY_ORIGIN_COLUMNS, ...EXCURSION_COLUMNS, 'starred', 'show_on_chart', 'day_tack', 'trigger_required', 'triggered_at', 'ref', 'order_type', 'risk_typed_minor', 'risk_typed_at', ...FEED_PLACE_COLUMNS, ...MISSED_COLUMNS, ...PLAN_WRITE_ONCE_COLUMNS, ...NESTING_COLUMNS]
