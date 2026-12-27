# HAMRAH-JOURNAL — build specification

**Owner:** Hamidreza Hashemi · **Budget: ~10 working days** · **Status:** approved to build
Normative. `CLAUDE.md` carries the rules; `ARCHITECTURE.md` carries the structure.

---

## 1. What this is

A local browser app for writing a **daily trading journal by hand**. One user, one machine, no
network. It replaces a Telegram channel where the same notes are currently typed and screenshotted.

The flow, exactly:

1. Create an account once — type, broker, opening date, starting balance.
2. Open the month page. Pick a day tab.
3. Write cards for that day: **Analysis**, **Trade**, **Result**, **Note** — any number, any order,
   each with text and screenshots.
4. Result cards move the running account balance.

That is the whole product.

---

## 2. Scope fence — unchanged by the larger budget

### In scope
Account CRUD · month view with a tab per day and month navigation · the four card kinds with full
CRUD (**five since 11c** — `#plan` is phase 2's, below, and its trigger fired) · multiple images per card (paste, drag-drop, picker; reorder, delete) · derived running
balance · confirmed cascade-correct deletion at every level · JSON backup and restore.

### Explicitly OUT — refuse these
MetaTrader or broker integration · statistics, analytics, charts, equity curves, win rates ·
tags beyond the four fixed hashtags · authentication or users · cloud sync, sharing, multi-device ·
PDF/HTML export · rich-text editor · mobile layout · Docker · CI · i18n framework ·
undo history · non-image attachments · a desktop shell (see `ARCHITECTURE.md` D-006).

> **A light theme left this list on 2026-09-16**, by the owner's approval of
> `docs/specs/PHASE4_SHELL_AND_POLISH_SPEC.md` §4 — he asked for it, and that spec rules it in. It is edited here rather
> than recorded only in the decision log because this list is the fence `scope-warden` enforces and the
> document `CLAUDE.md` makes the tie-breaker: a scope change written anywhere else leaves the next session
> reading a fence that is no longer true. Built on 13b as one more block in `tokens.css`, held to the same
> contrast assertions as the dark palette, plus a toolbar toggle — see D-183.
>
> **A third theme, «طلوع», is in** (THEME-1, the owner's rulings of 2026-11-19; D-1021): his MetaTrader chart's colours,
> one more block in `tokens.css` under the same contrast assertions, chosen from the toolbar's theme menu. Tokens only.
>
> **A live risk guard is in, by the owner's rulings of 2026-10-08** (`HAMRAH_LIVE_ASSISTANT_SPEC.md` §1.4 and §1.5,
> recorded as D-386): the journal may read MetaTrader on a timer **for the live features only**, and store the
> alerts it measures. It warns and never acts — "it never places, modifies or cancels an order" below is unchanged,
> and a warning still never blocks a save. Statistics, charts and every other item of the list above stay out; the
> rest of MetaTrader integration is `docs/specs/PHASE2_MT5_FILL_SPEC.md`'s and the day sync's, each ruled in on its own.
> The guard's **daily risk budget and profit lock** (`HAMRAH_LIVE_ASSISTANT_ADDENDUM_B` v0.3, part 1; D-403 … D-410) are
> part of it: more figures it measures and warns about, and still nothing it does. A prop-firm rule tracker stays out.
> **A day's start it cannot vouch for is «نامعلوم», and an alert proven wrong is voided, never deleted** (HOTFIX-BASIS-1,
> the owner's brief and rulings of 2026-11-17; D-1007 … D-1009): no limit is ever a share of a residue or of a start below
> a tenth of the account's initial balance, and a voided alert is kept with its evidence and counted by no reader.
>
> **Two prop-firm limits are in, by the owner's ruling of 2026-10-19/20** (PROP-1, `HAMRAH_PROMPT_QUEUE.md`; D-644 …
> D-651): the most the open positions may risk to their stops, and the most they may be down floating — each an optional
> percentage of the day-start balance or the equity, judged by the guard (R27, R28), capping the sizing panel's lots, and
> frozen in the day review. Two more figures it measures and warns about, nothing it does. **A full prop-firm rule tracker
> — daily-loss rules of a firm's own, trailing drawdown, profit targets, trading-day counts — stays out.**
>
> **Five entry stamps on each `#trade` are in, by the owner's brief of 2026-10-21** (GREEN-1, from
> `JOURNAL_REVIEW_FENEFX_96938.md` §5 G1, G2, G7, G10; D-653 … D-661): plan age, minutes since the last loss, trade N of
> the broker day and the streak before it, the session and the minutes to New York's open, his mood at entry — derived on
> every read, stored nowhere, shown on the card, counted for one day in the review and written to the export. **Statistics
> stay out**: no rate, trend or figure across days is drawn from them, and nothing else reads them.
>
> **Gates at the moment of decision are in, by the owner's brief of 2026-10-21** (GREEN-2, from
> `JOURNAL_REVIEW_FENEFX_96938.md` §6 Q1, Q2 and §5 G8; D-662 … D-670): a mood of his day's end puts a banner on every
> view until the rollover, a ✖ row in the sizing panel and one level-3 alert (R29); the picker opens on the first open of
> a day with no mood and asks under a result that closed a position; R6 counts positions and warns at the Nth, the strip
> saying «معامله n از max»; and on a day the balance is off (a prop account's default) the balance and today's money read
> «••••» until the eye is pressed, each look counted in the day review. **Everything warns; nothing blocks a save**, and
> the guard's figures are still MetaTrader's (D-388). It amends FIELD-1F's fence below for these alone.
>
> **The prop firm's own ceilings and its challenge are in, by the owner's brief of 2026-10-21** (PROP-2, FeneFX's
> 10K single-phase and 100K two-phase rules; D-672 … D-680), amending PROP-1's fence above for these alone: **the firm's
> daily drawdown** (R30, of the equity at broker midnight or, by his choice, the day's start balance) and **total
> drawdown** (R31, static from the initial balance or trailing from R8's peak), each warned at 60 %, 80 % and its breach,
> said on the strip, sent to Telegram, frozen in the day review (facts v8) and **capping the sizing panel's and «افزودن
> بعدی»'s lots** so a full stop-out cannot breach them — the tightest of the three caps named; and **the challenge on the
> account header**: its phase (1, 2 or funded, a label he sets), its profit target, what is reached, the trading days
> against the phase's least (a broker day with a closed position), the static total drawdown, and the simulation rule's
> breach banner until he archives the account. His own budget and halving stay the rules that fire first. **Everything
> warns; nothing blocks a save, and nothing is sent to the broker** (D-388). **Still out:** an automatic phase change
> (phase 2 is a new login, a new journal account), payouts, a firm's news and EA rules, recomputing a past day (no equity
> is kept), and any stored balance or equity.
>
> **His risk frame per symbol is in, by the owner's brief and rulings of 2026-12-16** (RISK-FRAME-1, D-1207, D-1208;
> migration 0094): two numbers per instrument row, typed in Settings → «حساب» → «ریسک هر نماد» — the most one trade on the
> symbol may risk **to its stop**, and the most the symbol may lose in a broker day — each a percentage of the day-start
> balance, empty for none, and **never above the account's own limit** (the smaller of the two is judged). R4, S3's symbol
> clause, «پنل»'s sizing, R11's allowance, the position checks and the plan form's default judge by the per-trade figure;
> **R33** «سقف ضرر روزانهٔ نماد» warns at level 2, once a broker day, when a symbol's **realized** loss reaches its day cap,
> and the panel's room on it is the smaller of R9's and what the cap has left. Nobody seeds a frame (C14). **Still out:** a
> live order removed when its symbol reaches the cap (that needs an EA version, and a live order stays — ruled), and a
> per-symbol ceiling in the EA (MaxRiskPct stays one global number, D-1208).
>
> **And the send counts what MetaTrader holds waiting** (RISK-FRAME-1 session 2, D-1209): every press reads the terminal's
> pending orders and positions; S5 counts the orders' risk to their stops against the firm's open-risk limit, S4 judges a
> capped symbol's day with its orders, and **S10** — the dialog's tenth row — refuses a second leg or order on the same symbol
> and side before break-even. Not read is ✖, never ✓; every refusal is a silent row of the dialog; a hand-placed order is
> still alert-only, never touched. «پنل» names the symbol when its own day cap is full.
>
> **And a new plan knows the most it may risk** (SIZE-CEIL-1, GATE 4b; D-1251 to D-1259): on a symbol with a frame, the smallest
> of its risk per trade, what is left of the symbol's day, of the account's day and of the open risk, each of the balance at the
> start of the broker's day. A new #plan opens at that size and one line under its lots names the limit; or it says there is no
> new plan (below the least per plan, the day's losing trades, the symbol's week in R), or that the ceiling is not known, never
> «open». **It refuses nothing**: his own figure stays, the save and the send gates are as they were. When the day's losing trades
> reach his number, today's page offers «پایان روز», and the end is his press. The scan file carries its symbol's ceiling
> (schema 3). The four figures of it are the account's settings, in «قوانین روز».
>
> **And a plan the chat wrote can be brought in, by two doors, both off until he opens them** (SCAN-2, GATE 4b; the owner's
> R1 to R7; D-1260 to D-1272; migration 0098). The chat writes one text block, «HAMRAH-PLAN» (`shared/scan/PLAN_BLOCK.md`), with this
> account's own symbol names. **The paste:** Ctrl+V on today's page opens the plan form with the block's figures. **The folder:** a
> file left in `<export root>\plan-inbox` becomes a row on today's page, and its press «ذخیره و ارسال…» saves the plan and opens its
> send dialog. **Neither sends anything: an order goes only by his confirm in that dialog, through every gate.** A block is read
> whole or refused with its line; its lots may lower the journal's size and never raise it; an old market read warns and refuses
> nothing; the folder offers one block once; no file is written, moved or deleted, and the simulator has neither door. And «تمدید…»
> on a plan MetaTrader ended by its time opens it again with a new time, and sends nothing. **Still out:** a send without his confirm, a
> symbol alias, a block that sets a risk or a limit, a plan on another day, and a live order's time moved in place (GATE 4c).
>
> **Nothing else moved.** Mobile layout is still out: the 600px column is a reading measure, not a responsive
> layout. And the budget did not move either — this cost hours that came out of the same day.
>
> **An installed web app is not a desktop shell** (2026-09-16, 13c). `docs/specs/PHASE4_SHELL_AND_POLISH_SPEC.md` §6
> approved a manifest, a no-cache service worker and a logon script that starts the built server. That is still
> the browser — Chrome's own window around the same client, with no wrapper, no native code and nothing to
> package — so D-006's line stands: **Electron and Tauri remain out.** Written here so the fence and the approved
> spec do not disagree (D-183's reason). See D-194–D-198.

> **Two derived figures are not the statistics this list refuses** (2026-09-16, 14). `docs/history/PROMPT_DAY14.md` built a
> **break-even win rate** — `1 / (1 + R)` from *one* plan's R:R, the rate that plan needs — and **risk in open
> plans** — the money the plans still open would lose at their stops, summed and divided by today's balance. Neither
> reads the outcome of a closed trade: no win rate *achieved*, no expectancy, no R-distribution, no adherence. Those
> stay OUT above and behind Phase 2's trigger below; "any statistic computed across plans" still means them. Written
> here so the fence and the build agree (D-183's reason) — narrowly, and not as a general carve-out. See D-203, D-204.

> **A `#trade`'s setup, entry checklist, plan answer and mistake tags are in, by the owner's brief of 2026-10-11**
> (session 6, D-449). "Tags beyond the four fixed hashtags" above still stands for everything else: these are four
> structured fields **on a `#trade` only**, chosen from two code registries (`shared/setups`, `shared/mistakes`), not
> free tags on any card and not a tag editor. Every one is advisory — the rule below holds: none can block a save, and a
> blank is never read as "no". **Statistics over them stay OUT** (the next session's, behind its own ruling), as does a
> setup on a `#plan`. Written here for D-183's reason: the fence `scope-warden` reads must be the fence that is true.

> **Who wrote an `#analysis` or a `#note`, and copying one, are in, by the owner's brief of 2026-10-12** (UX-4, D-467 …
> D-472). Two narrow things, and "tags beyond the four fixed hashtags" still stands for everything else:
>
> - **An author**: one structured field on `#analysis` and `#note` only — his own (blank), or `AI` with an optional
>   short name. It **records** that the text came from an AI; the app calls no AI, and "cloud sync, sharing" stays OUT.
>   Not a free tag, not on any other kind, and **statistics over it stay OUT** (the statistics session's, behind its
>   own ruling) — the field exists so that session can tell the two apart.
> - **Copy and paste of a whole card**, `#analysis` and `#note` only, to any day of any account: a new card with its
>   own copies of the images, inside the app. Never a `#plan`, `#trade`, `#result` or `#balance`, which hold money, a
>   link or a MetaTrader ticket; never the system clipboard; never a move, an export or a share.
>
> **Not built, and still his to ask for**: a filter on the day (all / mine / AI). He called it optional and
> `scope-warden` cut it — it changes neither what is stored nor how fast a day is written (D-472).

> **A Settings page for setups and AI sources is in, by the owner's brief of 2026-10-12** (SET-1, D-505 … ). It
> **reverses, for these two lists only,** the sentence two paragraphs up — "chosen from two code registries … not a tag
> editor" — and D-450's "no table, no settings screen":
>
> - **Setups** are rows he defines on the page (`#/settings`): a name, a version, a description, an ordered entry
>   checklist in his own words, and whether the setup has its own exit plan. One row is one **version**; a version a
>   card names is never edited — a change to its checklist or its exit plan is saved as a new version — and a version
>   he stops trading is retired, never deleted. "No setup" is built in.
> - **AI sources** are rows too: the name an `#analysis` or a `#note` gives its AI is chosen from the list (with a way
>   to add one from the card's form), a rename is a rename on every card, and a source in use is hidden, never deleted.
>
> **What did not move.** Mistake tags stay a code registry (`shared/mistakes`). The four fields are still on a `#trade`
> only and the author on `#analysis` and `#note` only; every one is still advisory and a blank is still never "no".
> **Statistics stay OUT** — the ids of a setup version and of an AI source are kept stable precisely so that the
> statistics session, behind its own ruling, can group by them. The app still calls no AI. No setup was created for
> him (BLSH is his to define). Not free tags, and not a general settings screen: two lists, and nothing else lives
> on that page. Written here for D-183's reason.

> **A `#plan` made from the calculator, a plan's setup, and either/or alternatives are in, by the owner's brief of
> 2026-10-13** (PLAN-1, D-519 … ). Three narrow things:
>
> - **A button in the scratch calculator** that opens the ordinary `#plan` form with the calculation in its boxes.
>   The calculator still saves nothing; the save is the form's, on his confirm.
> - **A setup on a `#plan`** — which **reverses** "as does a setup on a `#plan`" three paragraphs up. One field, the
>   same list a `#trade` names, so the trade recorded from the plan opens with it. The checklist, the plan answer and
>   the mistakes stay on a `#trade` only; statistics over any of it stay OUT.
> - **Either/or alternatives**: a `#plan` may be grouped with other plans of the same account as alternatives of which
>   one will be taken, may carry his own name for the scenario, and may name the `#analysis` it was drawn from. The
>   cards name each other; the open-plans total counts a group once, at its largest, until one is filled; and a plan
>   left open beside a filled alternative says it was not taken and reminds him to delete its pending order.
>
> - **One more live-guard rule, R20**: a level-2 warning when two alternatives of one scenario each have a position
>   open. It reads which positions the two plans lead to, by ticket, and no figure of any card (D-530).
> - **MetaTrader's Bid and Ask in the scratch calculator**, beside the entry he typed, so a difference between his
>   chart and his terminal is seen before a plan is saved. Read through the connector from the `symbol_info` call it
>   already makes; shown only while at most ten seconds old; **never stored and never an input to any figure**
>   (`docs/specs/ADDENDUM_live_quotes.md` §3, §5; D-532). Not a price in the toolbar, not live P/L, not a "fill from quote"
>   button — the addendum's A, B and C are all still unbuilt.
> - **Repeated alerts shown as one row** in the day's strip — display only; the event log is append-only (D-531).
>
> **What did not move.** The journal still never places, modifies or cancels an order — the reminder is a sentence
> (the rule below). A plan still has no stored status: "not taken" is derived. The live guard's budget is still
> MetaTrader's own figures (D-388). Not free tags, not a scenario planner, and no statistic across scenarios.
> **Asked for and not built**: re-reading an instrument's definition from MetaTrader (parked by the owner, 2026-10-13).
> Written here for D-183's reason.

> **Three sentences above are changed by the owner's brief of 2026-10-13** (REVIEW-1, session 1; D-536 … D-538).
> Written here, and not edited in place, so the fence shows what moved:
>
> - **A linked `#trade` takes its plan's setup when it names none.** "Every one is advisory … a blank is never read
>   as no" still holds, and so does "the checklist, the plan answer and the mistakes stay on a `#trade` only" — but
>   the setup is no longer written by his form alone: the write that links a trade to a plan (the day sync, the
>   automatic recording, his one press on the proposal) carries the plan's setup into a trade that has none, once,
>   and never over one he set, "no setup" included (D-536). A pyramid's later leg takes none: it follows leg 1's (D-540).
> - **The calculator's entry may start from MetaTrader's quote.** "Never an input to any figure … not a fill from
>   quote button" above is reversed for the scratch calculator's entry box only: filled once while empty, two
>   buttons to put Bid or Ask in, and nothing he typed ever replaced. **It gives the entry and nothing else** — no stop,
>   target or size is worked out from a price he did not choose; they wait for the stop he types (D-540). The quote is still stored nowhere, still gone
>   past ten seconds, and still no part of a card's form, the toolbar or any live figure. The calculator also opens
>   on the symbol he used in it last (D-537).
> - **A form is closed only on purpose.** A click beside a modal that has boxes never closes it, and `Esc` closes it
>   only while nothing is in it (D-538) — UX rule 2's "`Esc` cancel", narrowed.
>
> **The daily `#review`, its stored snapshot and the AI export came IN on 2026-10-13**, by the owner's brief and his
> rulings of the same day (DAY-REVIEW-1 session 2, migration 0031; D-541, D-542) — the brief's other half:
> - **One stored review per account per day**: his three answers (≤120 characters each) and an optional 1–5 rating,
>   beside the day's computed facts, frozen. Offered only for a closed broker day that is reconciled with MetaTrader
>   to the cent; otherwise the reason is shown and nothing is written. A draft is no row.
> - **The facts are one day's, each with its `n`** — trades, process, what the guard logged, plans and their outcome
>   by the analysis's source, entries against his hours. No rate, no trend, nothing across days.
> - **«خروجی برای AI»** writes `day.md`, `trades.csv` and `images\` for a day or a range to a folder outside the
>   journal. This is the one export the list above now allows: plain files for a reader, **never a call to an AI**,
>   never a PDF or an HTML page, never a share.
>
> **Still OUT, unchanged**: statistics, analytics, charts, equity curves and win rates — anything computed ACROSS
> days. The weekly review (§7) that will read these snapshots is its own session and its own ruling.
>
> **CTX-1 (owner's brief, 2026-10-14; D-559…D-563)** — «کانتکست روز» and the size's weight:
> - **IN**: one call per account per broker day (up / down / range), every change kept; a weight
>   `w = w_ctx × w_news × w_dd` on every size the calculator and the sizing panel give, each term shown; a setup
>   version's own least R:R beside the computed R:R (advisory); R25 and R26; the context in the review's snapshot, the
>   AI export and the backups.
> - **The one exception to "Still OUT" above, and its fence (scope-warden, binding):** v2 *computes* one suggested
>   weight per bucket from his closed trades — and answers that weight and the two counts that gate it (20 a bucket),
>   nothing else. No page, chart, win rate, expectancy, R-distribution or interval; no display of an achieved rate; never
>   applied automatically. Everything else in "Still OUT" stays out.
>
> **FIELD-1B (owner's brief and plan-dialog rulings, 2026-10-18; D-578…D-581)** — live figures inside an open `#trade`.
> "Not live P/L" above (D-532's bullet) is changed **for one place only**: an open `#trade` card linked to a MetaTrader
> position, while he has pressed «قیمت لحظه‌ای» on it.
> - **IN**: Bid / Ask with its age; the floating P/L in money and R; the distance to break-even (both commissions and the
>   swap in it); what the current stop locks; and the next pyramid add's allowed risk and lots, the sizing panel's own
>   answer. Polled at 30 s, 1, 2 or 5 min (a preference of the browser), and only while the card is unfolded and on
>   screen, the tab visible and the position open. A «پلن» link opens the calculator's existing seeded `#plan` form.
> - **Display only, stored nowhere.** No card, result, leg, guard row or figure the journal derives reads any of it. The
>   card's recorded risk and R stay on the stop when set (D-299, Addendum B §3). Not in the toolbar, not on a plan, not
>   on a closed trade, and not in any statistic or aggregate: "Still OUT" above is unchanged.
>
> **FIELD-1C (owner's brief and plan-dialog rulings, 2026-10-18; D-583…D-590)** — Telegram hygiene, and reminders on a
> `#note`. Journal-side only: no recorder change, no connector change, nothing placed.
> - **IN**: per rule, «ارسال به تلگرام» on or off in Settings; «ساکت کردن امروز» on an alert's line, to the broker
>   day's end; the same alert to Telegram at most once in N minutes (default 30) unless its figure changed, level 3
>   exempt. Every one of them holds back the **Telegram message only** — the alert is stored, shown, toasted and pushed
>   as before, and a held-back message is counted on its line.
> - **IN**: «یادآور» on a `#note` — a time on his clock, once / daily / weekdays (Mon–Fri), by the browser and/or
>   Telegram; snooze 10 min and done in the sidebar's «یادآورها»; the bell on the note; late («دیرکرد») and «ارسال نشد»
>   said, never dropped. A reminder is **not an alert**: not in `alert_events`, the day review, day.md or any count.
> - **Still OUT**: reminders on any other kind; a calendar of reminders; anything the reminder or a mute does to a
>   trade, an order or the guard's own rules.
>
> **FIELD-1D (owner's brief and plan-dialog rulings, 2026-10-18; D-593…D-600)** — his own tags, a star, and a filter for
> the day's cards. Journal-side only: no recorder, no connector, nothing placed. One migration, 0036.
> "Tags beyond the four fixed hashtags" in **Explicitly OUT** above, and D-449's "not a tag editor", are changed **for
> owner tags only**; D-472's cut of a filter on the day is lifted **for this filter only**.
> - **IN**: Settings → «برچسب‌ها», per account — create, rename, recolour (eight chip colours of the palette), an
>   optional emoji, archive and restore; a name of 20 characters at most, once per account whatever its capitals.
>   **No delete**: an archived tag leaves the pickers and stays on the cards that carry it.
> - **IN**: on any card, a «…» menu in its header to tick his tags on and off (several per card), shown as chips on the
>   header, folded or not; a ★ toggle on every card. **Neither is a card edit** — no `updated_at`, no revision until
>   FIELD-1E says otherwise.
> - **IN**: «فیلتر» beside the fold buttons — by kind, by tag (with «بدون برچسب»), «ستاره‌دار»; OR within a group, AND
>   across; «N از M»; remembered per browser; «پاک کردن فیلتر». **A view aid only**: the day review, the export and the
>   sync preview read every card. Exports carry the tags and the star (`trades.csv` columns, `day.md` marks); backups
>   carry `tags`, `card_tags` and `starred`.
> - **Still OUT**: any statistic by owner tag or by star; owner tags standing in for setups (§7's «tagged trades» still
>   means a setup) or for mistake tags; tags on accounts; reordering tags; a filter on any screen but the day; moving
>   the card's other actions into its «…» menu.
>
> **FIELD-1E (owner's brief and plan-dialog rulings, 2026-10-18; D-601…D-609)** — an edit history for every card.
> Journal-side only: no recorder, no connector, nothing placed. One migration, 0037. "Undo history" in **Explicitly
> OUT** above is changed **for a read-only history only** (scope-warden's wording): it records what changed, when, and
> who or what changed it. **It never restores a previous value** — no undo, no revert, no «بازگردانی این نسخه», no
> diff applied back — **with exactly one exception** (SETUP-BULK-1, D-1189; the owner's ruling of 2026-12-02 11:16): one
> press takes back the account's LAST bulk change of plays, whole — the play of the cards that change wrote, and nothing
> else. No single card, no older change, no other column. The exception above holds only while the rest stays read-only.
> - **IN**: `card_revisions` — one row per save that changed something, appended by the repository inside the write's
>   own transaction, for every kind; revision 0 at the creation; actors «دستی» (owner), «همگام‌سازی» (sync),
>   «بازیابی» (restore) and «سامانه» (system: the 0037 backfill and the automatic screenshots). Tags, ★, reminders,
>   the bin, an image reorder and a plan's either/or pairing are **not** revisions. A plan's closure is.
> - **IN**: a collapsed «تاریخچهٔ ویرایش (N)» at the foot of a card some save changed, read when opened, newest first:
>   time, actor badge, one line per field — its form's label, `from → to`, long text cut at 120 characters with the
>   whole in a tooltip — and image lines («تصویر اضافه شد» with its thumbnail, «تصویر حذف شد» with its name).
> - **IN**: `day.md` — a «تاریخچهٔ تغییرات» per changed card (time, actor, field names, no values); `trades.csv` — a
>   `revisions` column; backups carry the table; the account's delete counts the edits.
> - **Still OUT**: restoring, comparing or applying any revision but by the one undo above; statistics over the history;
>   a history of tags, stars or reminders; a history screen beyond the card's own accordion.
>
> **FIELD-1F (owner's brief and plan-dialog answers, 2026-10-18; D-610…D-619)** — the header's mood, its context's
> history, and «از سقف» off the tile. Journal-side only: no recorder, no connector, nothing placed. One migration, 0038.
> A **mood log** enters scope, narrowly (scope-warden's wording): an append-only record of how he says he feels.
> - **IN**: `day_moods` — one of eight fixed moods (آرام/متمرکز، مطمئن، بی‌قرار/عجول، مردد/ترسیده، حریص/FOMO،
>   عصبانی/انتقام‌جو، خسته، بی‌حوصله), an optional note of one line ≤ 80 characters, the instant in UTC; set for the
>   current broker day only, by the context's rule; every change a new row; the mood in force again writes nothing.
> - **IN**: a chip at the end of the context row (icon and name; the icon alone on a phone), and under the row two
>   collapsed histories — «تاریخچهٔ کانتکست ▸» and «حال و هوا ▸» — the latest three each, newest first, «همه (N)» for
>   the day's list; `day.md` a `## Mood (حال و هوا)` section and the context's `Sequence:` line; the review's facts
>   version 5 one read-only line «حال و هوا: …»; backups carry the table; the account's delete counts the moods.
> - **IN**: the tile without «از سقف». The peak and the drawdown are still computed and returned (D-558); rule 15c and
>   w_dd never read them.
> - **Still OUT**: statistics, analytics or charts over moods, and any join of mood with results (§7's, behind its own
>   ruling); an editable or deletable mood; moods of his own making; mood reminders or alerts; any effect of a mood on
>   a guard, a warning or a size. "Undo history" and the fixed hashtags are not touched.
>   *(Amended by GREEN-2, owner's brief 2026-10-21, D-670: the two mood prompts, R29, its banner and the sizing panel's
>   ✖ Q1 row are in — a warning, never a block, and never an effect on the size itself. The rest of this line stands.)*
>
> **FIELD-3 (owner's brief and plan-dialog answers, 2026-10-19; D-633…D-642)** — the trading sessions, one height for the
> region above the cards, and today's tab. Journal-side only: no recorder, no connector, nothing placed. One migration,
> 0039.
> - **IN**: «سشن‌های معاملاتی» — Sydney, Tokyo, London, New York and the London/New York overlap by each exchange's own
>   hours in its own zone (DST from the browser's tz database); active with the time left, upcoming with its start on
>   his clock, past muted, every line muted under «بازار بسته» on the broker calendar's weekend. Above the position feed
>   in the side column, folding to its own rail; with no side column, one reserved line under the header's calls with
>   the active session(s) alone.
> - **IN**: `session_notes` — one line ≤ 200 characters per session, written in Settings → «سشن‌ها», shown as the
>   session line's tooltip with a dot; backups carry it, a restore replaces it.
> - **IN**: the guard's lines, the sizing fold, «هشدار قیمت» and the alerts' line of counts as reserved rows on every
>   day; folded, a two-line area for today's level 3 («+N» past two runs); open, a fixed ten-line list that scrolls.
> - **IN**: today's day number pulsing in opacity; the still underline under reduced motion. (Since UX-14 item 1,
>   D-1198, a cell's text is its weekday — the date in its tooltip and accessible name — and it is that which pulses.)
> - **Still OUT**: sessions in alerts, exports, the review or any guard rule; session statistics; sessions of his own
>   making or other hours; holidays; reserved rows for the daily-limit note, the carry-over and the tally.

> **FIELD-1G (owner's brief and plan-dialog answers, 2026-10-18; D-620…D-628)** — a fixed live position feed beside
> the day. Journal-side only: no recorder, no connector, nothing placed, no migration, no new poller and no new request.
> A **position feed** enters scope, narrowly (scope-warden's condition): a read-only view of what the day view already holds.
> - **IN**: on today's view only, for the open account, one line per MetaTrader event on the day's own `#trade`
>   positions — the fill, a partial close (the volume before and after), the close (exit price and net money), each
>   stop and target move — newest first, 30 lines and «قدیمی‌تر (N)»; each line's time, the trade's #NN, an icon and
>   the #trade history's own tone and R; a press goes to its card, clearing the day's filter when it hides the card.
>   Fixed beside the column on its inline-end side while the window leaves `--feed-room` there; folded to a rail,
>   remembered per browser. The guard's status gains `moves_at`, so a move the tick keeps re-reads the day once.
> - **IN**: the #trade card's history line takes the same tones: «قفل» in the green, «کمتر شد» for a stop moved
>   toward the entry and still losing (§67, approved).
> - **Still OUT**: statistics, counts or charts over the events; a feed for another day or a history of days; alerts,
>   plans, notes, reminders or moods in it; positions whose `#trade` is on another day or in the bin; a phone version;
>   settings for it (line count, side, interval); a second poller or a request of its own; the #NN on the card's
>   header (scope-warden deferred it — D-627 — until the owner confirms it again).

> **WAIT-1 (owner's idea of 2026-10-22, brief and plan-mode ruling of 2026-10-28; D-785…D-791)** — «فهرست انتظار», a
> pre-written list of 5–30-minute tasks away from the market for the idle minutes between setups. Journal-side only: no
> recorder, no connector, nothing placed. One migration, 0047. Scope-warden: approved with cuts.
> - **IN**: `wait_tasks` (title ≤ 80, note, kind PROJECT/STUDY/BODY/LIFE/NONE, 5–30 minutes, TODO → DOING → DONE, SKIPPED
>   to the bottom), seeded once with his eight; one list for the journal. A box under the sessions box, folded by
>   default: «شروع» on the top task with «یادآوری در پایان», a quiet countdown, «تمام», «رد», add/edit/delete, drag to
>   reorder, Space to start or finish. With no side column, one line at the end of the sessions' row.
> - **IN**: the end-of-task ring is a FIELD-1C reminder: `reminders` belongs to a #note or a task, exactly one.
> - **IN**: the box opens itself once after ten quiet minutes in a session (flat by the guard, no pending plan), never
>   while a position is open, a plan is pending or the page cannot tell; a position opening folds it.
> - **IN**: day facts v12 — «کارهای انتظار انجام‌شده: 3 (40 دقیقه)».
> - **Still OUT**: projects, tags, sub-tasks; a done-today list or «دوباره» (scope-warden cut); keyboard reorder; any
>   sync; notifications beyond FIELD-1C's reminder; counts or colour that hurry; per-account lists in the UI.

> **AI-1A (owner's brief of 2026-10-22, inputs and plan-mode rulings of 2026-10-28; D-795…D-803)** — «گفت‌وگو», Claude
> beside today's tab, replacing the third window he sent screenshots to. The server alone holds the key and calls the
> API. One migration, 0048. Scope-warden: approved with cuts.
> - **IN**: a box in the side column under the waiting list, today's tab only: the day's conversation, the token meter in
>   its heading, a question with up to 4 pasted screenshots (Ctrl+V), Ctrl+Enter to send, the answer streamed. The
>   conversation is kept per account and broker day (`ai_threads`, `ai_messages`); the screenshots are not (D-797).
> - **IN**: every question carries today's context pack — DAY-REVIEW-1's `day.md` for today's last 10 cards, the rules in
>   force, the guard's figures, today's #plans as the day's confirmed levels — and the fixed prompt contract (D-800,
>   D-801). Nothing from another day.
> - **IN**: the time gates in code, on by default: MORNING before the allowed hours, ALERT for one yes/no question within
>   10 minutes of an R24 on a #plan, EVENING after «پایان روز». Shut — the thread still readable — while a position is
>   open or not known to be flat, in the simulator, without a key or past the day's budget (D-799, D-803).
> - **IN**: a daily token budget per account (50,000 by default), a hard stop with no retry; the model per account
>   (`claude-sonnet-5-5` by default); the key in `secrets/` with its expiry date, the box saying so from 7 days out; a
>   refused key or spent credit said in plain Farsi.
> - **IN**: «ذخیره به‌عنوان #analysis» (author AI, the existing fields) and «ساخت #plan» (the plan form seeded from the
>   answer's scenario; his Ctrl+Enter creates it) — one click each, nothing written without it.
> - **Still OUT**: attaching another day (a later item); the morning card, the evening draft and weekly mining (AI-1B…D);
>   SIG-A's proposal in the pack until SIG-A exists; any call while a position is open; retries; advice on a position.

> **AI-1B (owner's inputs and plan-mode rulings of 2026-10-28; D-804…D-808)**: the morning card. No migration.
> Scope-warden: approved with cuts. Item 00, the key form's four failure lines, is its own commit (D-804).
> - **IN**: one #analysis card per broker day, author AI, signed with the Claude source. It holds a Farsi D1/H1
>   structure narrative, then 2–3 zones, each naming its source and its price pair with Latin figures. Below them come
>   «پیشنهاد کانتکست: —» (SIG-A is not built) and «حداکثر دو ناحیه را تأیید کنید».
> - **IN**: the bars come from the connector's existing M1 read (D-474), with no connector change. The server aggregates
>   them into the last 30 closed D1 bars and the last 48 closed H1 bars. A bar is used only once it has closed (R4,
>   D-805).
> - **IN**: the candidate zones are computed in code: yesterday's high and low, today's high and low so far, and at most
>   one tested high and one tested low on H1. Claude chooses among them. Every price in the card must be in the bar pack
>   within one tick, or no card is written (D-806).
> - **IN**: the card runs by itself in the 30 minutes before the first allowed hour, once per broker day. The «کارت صبح»
>   button asks again with the same gate and budget. A call runs only if its answer fits whole in the day's budget. Any
>   refusal is one line in the box (D-807).
> - **IN**: «ساخت #plan» per zone, in «گفت‌وگو» only. The zone's level is the entry; side, stop and target are left
>   empty, and the plan is linked to the card.
> - **Still OUT**: SIG-A's context proposal; buttons on the card in the feed; a timeframe parameter on the connector;
>   any card while a position is open, in the simulator, or after the allowed hours begin (gates on).

> **AI-1C (owner's brief and plan-mode rulings of 2026-10-30; D-827, D-828)**: the evening draft of the day review. One
> migration, 0049, handed over. Scope-warden: approved with cuts.
> - **IN**: after «پایان روز», one call per broker day by itself, never before it (gates on or off), never while a
>   position is open or unknown, never in the simulator. «پیش‌نویس مرور» in «گفت‌وگو» asks again, with the same gate and
>   budget. A call runs only if its answer fits whole in the day's budget. Any refusal is one line in the box, no draft.
> - **IN**: the input is today's export only: `day.md` with every card and the day's «گفت‌وگو», the facts computed now,
>   each trade and each plan not acted on by a ref, the counts, and the allowed reasons and tags. Every figure in the
>   draft must be one the input prints, exactly, or the whole draft is refused (D-827).
> - **IN**: the draft waits in the day's thread. The review form opens with its three lines, best first, each marked
>   «پیش‌نویس Claude» until he edits it. Per trade, a close reason and mistake tags from the registry, each with its own
>   «اعمال» (the card's ordinary edit). The plans not acted on are listed with their verdicts and Claude's line.
> - **IN**: «ذخیرهٔ مرور» as today. The server records, per answer, whether it is the draft's line unedited
>   (`day_reviews.*_from_draft`, 0049). The page never sends these flags. `day.md` gains the day's «گفت‌وگو» (D-828).
> - **Still OUT**: a facts version bump; a marker on the saved review (deferred to STATS-1); a drafted rating; advice
>   on size, risk or rules; another day's data; a draft for a day other than today's tab.

> **SIG-A core (owner's brief and plan-mode rulings of 2026-10-31; D-851…D-859)**: the SP2L detector and the 09:30
> context proposal, in SHADOW mode. One migration, 0052, handed over. Scope-warden: approved with cuts.
> - **IN**: the detector in `shared/sp2l/`, the one implementation — the reference script's rules bit for bit (the
>   October file's 201 hits; its 60 trades among them), every threshold a ratio (R3), closed bars only (R4). Every
>   minute 10:32–15:13 broker on the watched account, it keeps each hit as a SHADOW row — the context in force, news
>   ±15 min — and writes nothing else: no alert, no Telegram, no toast, no weight, no gate, no order (D-388).
> - **IN**: at 09:30 broker, a proposal of the day's context from the 01:00–09:30 M5 bars, shown on CTX-1's control
>   with one-click accept — a normal call; his stays the only context in force. «نامعلوم» under 60 M5 bars.
> - **IN**: the connector's `/bars` answers each bar's open and close when asked with `ohlc=1` (owner's ruling,
>   amending D-474) — the same call, the allow-list unchanged; without the flag, the answer is as before.
> - **IN**: «سیگنال‌های امروز (سایه)», folded, today only; both appear with no reload (DS S4).
> - **Still OUT**: alerts and the plan draft (SIG-B, blocked); the condition engine and the AI quality verdict (the
>   2026-10-30 amendment — built in the next session, below); the trade walk and money backtest (SIG-C); the proposal in
>   the AI pack; a past day's shadow list; any change of a weight, a gate or a parameter by a signal.

> **SIG-A engine (the owner's amendment of 2026-10-30 and plan-mode rulings of 2026-10-31; D-860…D-866)**: the if-then
> condition engine and the blind AI quality label, both SHADOW. One migration, 0053, handed over. Scope-warden: approved
> with cuts.
> - **IN**: every minute, on the watched account, each of today's open #plans and every plan whose position MetaTrader
>   holds open: its PLAN-3 rules on settled bars (R4 without a clock) — an M5 close or a trade beyond the invalidation
>   level, 1R from the quote (once a minute), leg 2 as `detectSp2l` on M5 after the fill, the exit time. Each rule that
>   fired is kept once with its bar or minute, shown as one calm line on the plan's card and the latest on the strip, his
>   clock; an optional tone, off by default (this browser's). Never an order, a stop move, a toast or a Telegram. The
>   same code runs in the simulator on replayed bars.
> - **IN**: after the day's evening draft was tried, and not before 15:13 broker, one blind call labels the day's shadow
>   signals and #plans high or low with one sentence, from each one's facts before entry only — a plan as first saved —
>   under the draft's gate and budget. The first label stands; nothing is shown or alerted; the export carries it.
> - **IN**: `day.md` writes each rule that fired under its plan; the analytics export gains `invalidated_at`,
>   `plan_invalidated_at`, the labels, and `v_signals`.
> - **Still OUT**: any action on a trigger; alerts beyond the strip line; a label on screen; SIG-B; STATS-1's own
>   comparison of R by label (it reads the export).

> **SIG-C (the owner's brief and plan-mode rulings R1–R4 of 2026-11-02; D-886…D-890)**: edge health and the
> live-vs-backtest reconciliation, weekly and silent. One migration, 0056, handed over. Scope-warden: approved with cuts.
> - **IN**: once a week — broker Saturday from 01:00, Sunday, or a weekday before 09:30 when the weekend was missed — on
>   the watched account, the declared candidate (`pyramid_run.py`'s `pyr_rr2.0_max2`, its parameters unchanged — R1) over
>   the 60 broker days of MetaTrader's own bars before that Saturday (`/bars`, the recorder stores none), proved whole by
>   a 61st: trend days, trades, ΣR with Σ net, max drawdown with its money, by hour. Missing or refused history: no row.
> - **IN**: each SHADOW signal of the window his closed trade was taken from — matched by its MetaTrader entry inside the
>   signal's own E1 window — stored with the backtest's fill and exit beside his, and the gap on the signal's 1R with
>   its money at his volume.
> - **IN**: «سلامت لبه 60 روز: …» (greyed «نمونه کم» under 8 trend days) and the last week's summed gap, in the header's
>   last row, today only; the gap line on the #trade. No alert, no toast, no Telegram, nothing that changes a parameter.
> - **Still OUT**: SIG-B and any alert; a parameter changed by the job (an owner's ruling with a new backtest folder);
>   signal-list parity live vs backtest; an analytics view; a weekly page; edge health in the simulator.
>
> **TAG-2 (owner's note #N-86QQX items 6 and 5, his rulings of 2026-11-23 14:46 and in plan mode; D-1084, D-1085)** —
> his tags on a lesson. One migration, 0082 (additive), handed over. FIELD-1D's "a filter on any screen but the day" is
> lifted **for the lessons page's tag filter only**. Scope-warden: approved, nothing cut.
> - **IN**: `lesson_tags` — any account's tag on any lesson of the journal's library (his plan-mode answer: every
>   account's tags; an account switch changes nothing on «درس‌ها»); the cards' own chips and «…» on each lesson row
>   (a tick writes at once, not a lesson edit) and in the lesson form (saved with the lesson, one transaction); a tag
>   filter beside «محرک» («همهٔ برچسب‌ها», «بدون برچسب», each tag some lesson carries, by account when more than one).
>   Backups carry `lesson_tags`; an account's delete says how many lessons lose one of its tags (rule 6).
> - **Still OUT**: his habits as triggers (reading A: they are tags); a `#word` typed in a text read as a tag; tags in
>   the lesson import's markdown; tags on a day review, a wait-list task, a play or anything else not a card or a lesson.
> - **Done since** (SEARCH-1, D-1175, D-1177; BATCH 8): the search reading a lesson's tag names — «جست‌وجو» finds a lesson
>   by any account's tag on it. The lessons page's own search box is unchanged.

### The advisory-only rule — the one home of this rule

**The app advises. It never acts, and it never overrules him.** Two halves, both absolute:

1. **It never places, modifies or cancels an order.** Any MetaTrader integration is **read-only, forever**: it may
   read symbols, orders, positions, deals and the account, and nothing else. How that is enforced when a connector
   exists — a guard test over the connector source — is specified in `docs/specs/PHASE2_MT5_FILL_SPEC.md` §4. **It was built on
   day 16, first, before any connector code** (D-234): `shared/read-only-connector.test.ts`. **Know what it is:** a
   token scan, weaker than a syntax-tree walk, that allows eight named calls and refuses every runtime name
   resolver it knows of. It allows *calls*, not *fields*. Its rules and limits are D-236 and D-237.
2. **A warning never blocks a save.** Risk, R:R and loss-limit warnings are advice about his own discipline; the
   save is always his (`docs/specs/PHASE2_PLAN_CARD_SPEC.md` §6). **This is about his judgement, and only that.** A
   *mismatch between two systems* — the terminal logged into one account, the card belonging to another — is not
   a judgement but an error, and it **refuses** (`docs/specs/PHASE2_MT5_FILL_SPEC.md` §17, D-244). Read that section before
   making any refusal in the MetaTrader path "consistent" with this rule; the two are different things.

Every other document points here rather than restating it (D-228). Before 2026-09-17 three of them cited
"`CLAUDE.md`'s advisory-only rule", which never existed (`docs/history/CLAIMS_AUDIT.md`).

> **Copying a plan's numbers is not MetaTrader integration** (2026-09-16, 14b). A saved plan's size, entry, stop and
> target each copy to the clipboard, for him to paste into MT5's order ticket. The app writes a string to the
> clipboard and nothing else: it does not read from MT5, write to it, or place an order. The integration above stays
> OUT, and when it comes it is read-only under the advisory-only rule above. See D-207.

> **The open plans' numbers in an always-on-top panel are in, by the owner's PIN-1 brief and his plan-mode rulings of
> 2026-11-16** (D-1005, D-1006). His words: "I copy a plan's numbers into MetaTrader by hand, and every switch hides the
> journal."
> - **What it is**: «پنل پلن‌ها» on the day view's toolbar opens the browser's own Document Picture-in-Picture window
>   (Chrome/Edge 116+). It is feature-detected, so where the browser has no such window there is no button.
> - **What it lists**: the active account's open `#plan`s, drawn from the day page's own reads. Each shows its name,
>   play, side, and the four numbers of MetaTrader's ticket. One press copies one number, exactly as 14b's icons do, and
>   the panel says «کپی شد».
> - **Read and copy — and the chart lines only**, under the note above. It has no send, no edit, and no money of any kind.
>   Its one write, by his UX-11 item 3 (D-1067, amending D-1005): under each plan's figures, a switch per line — entry,
>   stop, target — saying which of the plan's lines «Hamrah Prep» draws on his chart; nothing left drawn takes the plan
>   off the chart. The journal's own plans file, not MetaTrader: it is still not MetaTrader integration.
> - **Not a desktop shell**: it is Chrome's own window around the same client, so D-006 and 13c's line stand.
> - **Its rulings**:
>   - The guard's five-second read keeps running while the panel is open, so a fill MetaTrader records leaves it (Q1;
>     amends D-386).
>   - It closes with the day view (Q2).
>   - A plan MetaTrader already holds is marked «در متاتریدر» and stays copyable (Q3).
> - **The play shown there** is his brief's. PLAY-1's "a play on the day page beyond that list" is unchanged, because
>   the panel is not the day page.

> **A practice simulator is in, by the owner's briefs of 2026-10-22/23** (the SIM track, SIM-0 … SIM-3,
> `HAMRAH_SIM_SPEC.md`; D-72x … D-758): a replay of recorded bars drives a second journal instance (`instance
> SIM`) with its own data root, ports and account, and **no path to WORK's data, the real connector or the
> broker** (D-72x; the launch refusals are unchanged). It reads no real MetaTrader and writes no real order.
> **SIM-3's narrow additions, by the owner's rulings of 2026-10-24:** (1) the WORK server (8787) may supervise
> **one child process, the SIM launcher** (`server/sim/supervisor/`), started on demand and ended by a stdin
> lifeline and a heartbeat — this **reverses D-245/D-268 for that one child only**, and the SIM journal is shown
> in an iframe in the same window; (2) a Settings page for the bar file and the broker offset, a day picker and
> scenario packs (one editable JSON of day lists, data and not code); (3) **a result screen that is one day's
> `dayFacts`** (trades, R, adherence, MISSED, moods, gates that fired), tagged mode=SIM, and nothing else. Alerts
> (toast, Telegram, browser notification) are OFF in SIM. **Still out: statistics across days or sessions** — no
> rate, trend, streak or score over simulated days, no "STATS" of the simulator — a supervisor for any other
> process, a second child, and a SIM write to WORK. STATS-1, if it comes, is its own ruling.
> **SIM-4's mechanical player, by the owner's brief and plan-mode rulings of 2026-11-01** (D-881 … D-884): in the
> simulator only, a switch in its transport bar lets a player take every SP2L hit the 09:30 proposal allows, sized by
> his SIM account's own rules, in **a twin SIM account of its own**, on **the replay's own second book** — never
> MetaTrader, never an executor request file, never his journal (the route does not exist there). Its cards are written
> by the day sync's engine, read-only to him, marked «مکانیکی», and labelled `actor = MECHANICAL` in every analytics
> view; one quiet line in the bar says its played day. Still out: the comparison report («مکانیکی در برابر من» is
> STATS-1's), any alert or toast of it, and the player outside the simulator.
>
> **A statistics page is in, by the owner's STATS-1 brief and its amendments, and his plan-mode rulings of 2026-11-02**
> (STATS-1A, D-893 … D-903): «آمار», one account over a range of journal days, computed on every read from ANALYTICS-1's
> datasets alone and stored nowhere — «اجرای پلن», the cells of what worked and what cost (expectancy and R-sum by the
> brief's nine dimensions, every cell with its n, under five trades its n alone), the mistake table, the equity curve
> (balance, the day's lowest equity from the MAE readings, the peak, R31 and R30) with profit factor, the largest fall,
> the longest losing streak and the worst day, and the missed setups; money leads every R (R5). «ذخیرهٔ CSV» is the
> analytics export into a folder Windows' dialog asks for; «خروجی برای AI» on the page adds the range's `stats.md`.
> **Still out:** any recommendation text; anything stored; WORK and SIM, or his rows and the mechanical player's, in one
> report.
> **Part 2 is in, by the same brief and his plan-mode rulings of 2026-11-02** (STATS-1B, D-905 … D-908), in the places
> part 1 held: Jeff's 2×2 (process right/broken × won/lost, every closed trade in one cell, his two captions), the three
> monthly skill scores (IDEA · EXECUTION · PERFORMANCE, 0–100 from parts with n ≥ 5, «کمترین» on the lowest), BRK-3's
> «پیش‌بینی بریک‌اوت» (every stamped plan, taken or not, by bucket of each BRK-1 figure) and «ضبط حرکت», «مکانیکی در برابر
> من» (inside the simulator only: his trades beside the player's on the days it placed a plan, never merged) and the two
> speed medians; the weekly `stats.md` carries them after «اجرای پلن». Still out besides the above: "legs with
> precondition met" (no stored fact; measuring it is a schema change of its own), a stored score, and any word of advice.
> **R completeness is in, on «آمار» only, by the owner's STATS-1C brief and his plan-mode rulings of 2026-11-13**
> (STATS-1C group A, D-986), from `v_trades_enriched` alone: expectancy as the mean per trade, never bare — money and R,
> its n, «R نامعلوم: n» for the trades with no R (never 0, never dropped) and the 95 % bootstrap interval of the R mean
> (10 000 resamples, a fixed seed: the same journal, the same interval); below 20 trades the figure stays, marked «نمونه
> کم است» (his Q2 — an exception to R2 for these figures); average win and loss with their ratio; rolling expectancy over
> the last 20 and 50 trades as a line, in dollars first with R one press away (Q1); and the same per play — a play being
> the trade's setup version, his «بدون ستاپ» and the never-tagged as rows of their own. Still out: a stored play or play
> field, a figure in the weekly `stats.md` (scope-warden's cut), and anything of it on the day page.
> **The page's layout is in, by the same brief and rulings** (STATS-1C group B, D-987), from `v_trades_enriched` and
> `v_days` alone: a KPI row at the page's top (his B1 — «اجرای پلن» second) — win rate (net > 0 of every closed trade),
> trades, expectancy, average win and loss, and the daily and total drawdown as bars against the account's own R30 and
> R31 caps, each the range's worst measured day by the curve's own lowest equity (never today's; a day with no reading
> counted, never read as 0) — R31 trailing said in words and not measured, since the journal keeps the peak by day and
> MetaTrader trails it by deal; the daily P&L as bars with the running total on one axis, dollars first; the outcome split as
> one segmented bar (Q3 — no donut): outside plan → exit before target → breakeven (every close «سر به سر», or net 0) →
> win → loss, the win rate beside it (Q4); and a trade table — new — with «طبق پلن» and the R:R its prices planned.
> Still out: "markets by profit" until a second instrument has trades, hover or tooltips on the charts, sorting or
> filtering the table, and a profit or loss tint on any chart.
> **A map of the days is in, by the owner's words of 2026-12-18 14:00 and his ruling of 2026-12-25 17:28** (HEATMAP-1,
> D-1232, D-1233): «نقشهٔ عملکرد», a dialog opened above the month strip — one account's days over six months, each cell
> coloured by the day's result as a percent of that day's start balance, and over it the range's trades, wins, losses, win
> rate, net, best and worst day. Every figure is «کارنامهٔ روز»'s or «آمار»'s own, computed on the read, stored nowhere.
> **Still out:** a filter by symbol, a number inside a cell, advice of any kind.
>
> **The trade table is on the day's page too, by the owner's UX-10 brief and his rulings of 2026-11-17** (UX-10B item 7,
> D-1018): one table on both pages, widened with the symbol, the side, the entry, stop and target, and the swap and
> commission; on the day's page it is folded by default, read only when opened, and lists the closed trades filed under
> that day; its money is veiled where the balance is. This narrows the line above ("anything of it on the day page") for
> the trade table alone: expectancy and the per-play figures stay on «آمار».
> **The structure re-check is in, by the same brief and his rulings of 2026-11-17 and 2026-11-18** (UX-10B item 8, D-1019;
> migration 0075): on his press, on the current broker day of the account the guard watches and once its 09:30 proposal
> exists, the proposal's own reading over the last 102 closed M5 bars — a measurement, never a switch, and nothing stored.
> «پذیرفتن» makes it his call from that moment for what comes after: later fills' R25/R26, the sizing of plans he types or
> builds from an analysis card, the next add and the status line. The 09:30 proposal and his 09:30 call stay the day's
> reference: the prep trend, a prep level's grade and size, the signals and «آمار»'s suggested weights never read it.
> **Plays are in, by the owner's PLAY-1 brief and his plan-mode rulings of 2026-11-13** (PLAY-1A, D-990 … D-995;
> migration 0070), **as setups — no new entity** (his Q2): a play is a setup's **name**, stable across its versions
> (PLAY-1, PLAY-2, a candidate such as T-3ID — rows he creates on Settings; SP2L v1.0 stays a row of its own), and a
> version is a version. «آمار» groups the per-play rows **by name, the versions under it**, through two derived columns
> (`setup_name`, `setup_version`) — which reverses STATS-1C's "a play being the trade's setup version". **A setup may carry
> one mark, «روز روند» or «روز رنج»** (`setups.day_context`), so a **prep-born** `#plan` opens with the play of the day's
> prep context; no other plan is pre-filled. **On the `#plan` form only, the play is the one field that blocks a save**
> (his Q4): the form saves when a play or «بدون پلی» is pressed, never blank — a narrowing of "every one is advisory …
> none can block a save" above for this one field, on this one form; a plan the sync or a restore writes, every plan
> before 0070 and every `#trade` stay as they were, and a trade is never blocked. **Today's untagged trades** are listed
> under «روز تمام شد» once he ends the day, one press each (his Q3); the write fills a blank only, never over a play he
> set, «بدون پلی» included. **A MISSED plan's play is measured**: «آمار»'s missed block shows, per play, the verdicts,
> target ÷ (target + stop) and the mean of a *hypothetical* R (TARGET = the plan's own reward ÷ risk, STOP = −1, the rest
> unknown — never 0) — never summed with, and never in a row of, the real trades' figures. **PLAYS-1B built the one
> screen, «تکمیل داده‌ها»** (D-996 … D-999; his brief and plan-mode rulings of 2026-11-13): **every trade and every plan
> of a range with no play** — widened from the split's "MISSED plans" by his Q1 — oldest first, one press each, written
> into a blank only, each with its history row; a plan a listed trade was recorded from is never a row of its own: it
> rides that trade's press there, and only there (today's «روز تمام شد» list is as it was). **PLAYS-1C built the trades
> with no R** (D-1001 … D-1004; migration 0071, his plan-mode rulings of 2026-11-14): on that screen each closed trade of
> the range with no R from a stop, with its cause in words (no stop when set · a stop set later, its moment unseen · risk
> unknown); a risk he types afterwards in money, **once: final after a 15-second undo** (his Q3), the R previewed while
> he types, stored with its moment — the schema refuses any change of it, and the undo's window is the app's (his Q1) —
> one history line a press, the undo its own (his Q2); **kept apart** from every R figure (PLAY-1A's Q1): «آمار»'s
> expectancy tile gives them a second line, the expectancy's own figure, money · R, interval, n and «نمونه کم است» (his
> Q2), the export marks each R with its basis (`r_basis`, `r_missing`, `r_typed` beside `risk_typed`), and nothing on the
> card (his Q4). Still out: a plays table or any play column on a card, a play on the day page beyond that list, money on a
> hypothetical figure, and a checkbox or bulk button on that screen (his brief: one press per row).
>
> **A play named after the close is judged apart** (SETUP-BULK-1, D-1186 … D-1188; migration 0092; his ruling of 2026-12-02
> 11:16): a closed trade whose play was put on it after its first exit — by timing, in bulk or by hand, unless its plan held
> that play before — leaves the per-play table for one of its own under it, is one value of its own in the cells, is marked
> in the trade table, in `trades.csv`, in the analytics CSV and in `day.md`, and makes no day of the 30-day challenge
> adherent. Derived from the card history, never stored, and never a block on naming a play late.
>
> **The play of many cards in one action** (SETUP-BULK-1, D-1189, D-1190; his rulings of 2026-12-02 11:16): «تغییر گروهی پلی»,
> on «آمار» beside the per-play table. His list is pasted as he keeps it; a play is pressed; the preview names every card that
> would change — the plan of a pasted trade, the trades of a pasted plan and the legs of their position come along, each said
> with what brought it — and every card that stays, with its reason. One press writes them all or none, and is refused if
> anything changed since the preview; one press takes back the LAST such change, whole, until the next one on that account.
> Never: an open trade, a plan with no trade, a plan whose order is or may be in MetaTrader, a trade that answers its play's
> checklist, a card in the bin, another account's, a retired play as the target, the simulator. Still out: any other field
> changed in bulk, an undo of an older change or of one card, a filter or a date range in place of the codes.
>
> **The questions after a result are in** (HOUG-1, the owner's rulings of 2026-11-19; D-1024, D-1025; migration 0076): when
> a position MetaTrader held closes, a dialog asks «حالت الان؟», «طبق پلن؟» and, on an entry that looks unplanned, «چه
> چیزی مرا وارد کرد؟» — opening by itself, the one exception to UI_DESIGN_SYSTEM S5, never over another dialog, closed
> unanswered only through a warning that names what is left, which comes back under «روز تمام شد». It records; it blocks
> nothing, and nothing is ever held behind it but by two keys. **The built-in no-setup choice is «Main», a play of its
> own** (HOUG-1 item 8; D-1026, D-1027): named so on every screen and in the exports (`Main` where they spelled `none`),
> never outside an account's setup list, and a new `#plan` opens with it pressed — narrowing PLAY-1A's "never blank"
> above to a chip he clears. «آمار»'s report breaks it down by his own tags; the page's table is queued.
>
> **A plan's structural cancel is in** (PLAN-CANCEL-1A, the owner's brief of 2026-11-20 and his rulings of 13:43 and 13:57;
> D-1043 … D-1047; migration 0079): **before a plan fills, a touch of its structural level makes it void** — the level's
> side read against the entry: below the entry, the Bid at or below it; above, at or above. The plan form holds it in one
> closed, optional box with «چرا», the plan's own «ساعت انقضا» on the broker's clock, and «ابطال بعد از پر شدن» — the
> plan's one invalidation, now his to edit. **«متاتریدر» opens with the matching fields filled from the plan** — the price
> condition from the level, the cancel time from «ساعت انقضا»; he may change or clear either there, **what the dialog sends
> is what the order carries, and the plan's own fields are never rewritten by it**; empty, today's defaults. A plan time
> already past, or past the trading day's end, is said in the dialog and never sent as another time. A live order is
> never touched by an edit of these fields: the card says the order does not carry them and offers the one press that
> cancels and sends again (D-388 stands). **A plan never placed closes by itself** — «لغو ساختاری» at the touch, kept as a
> plan condition event, and «منقضی شد» at its own «ساعت انقضا» — by the lapse rule's machinery and holds; no Telegram, no
> order, no toast. After a fill the line stays as what the plan said, and nothing reads it. Still out: the chart lines
> and the follow of a voided plan (PLAN-CANCEL-1B, queued); a closed-bar or a second structural level.
>
> **A plan with two targets is in, by the owner's rulings R1–R7 of 2026-12-23 and «all yes» of 2026-12-24** (PLAN-PARTS-2,
> D-1235 … D-1249; migration 0096): one #plan, one entry, one stop, one expiry — and two halves, each its own order at its own
> target, both sent by one press and one confirm, and cancelled by one «لغو سفارش». A half refused beside a live one is said on its own line and nothing is cancelled for it. The plan's volume stays the total; he may move the split, which opens at half and half to the lot step. The
> halves are judged as one plan on the sum of their risk, each half's R:R on its own target, and no figure of his risk frame changes. Filled, they are two #trades of the one plan and one leg of the pyramid: the guard judges them once, on their sum, and R6's day counts them as **one trade** — so R6 at its most leaves a half still waiting while the other is an open position, and every other reason removes it. «پنل پلن‌ها» offers it as two rows to copy, one per half, and its card copies it by its two order strips, never the total or the first target from the figures above them. The scan file keeps the plan while either order is live. The exports and the scan file say both targets and which half a trade was; **the statistics still count the two #trades as two** until STATS-2 groups them. A missed one is in no mean of hypothetical R until its second target is read (MISSED-T2-1). **The second half's
> stop is moved by hand after the first target, and target 2 is not on MetaTrader's chart**: the card says both. Still out:
> three targets, a second target on the fast plan, an order moved by the journal, a half sent again alone.
>
> **The day told in order: #live and one card drawn under another are in, by the owner's LIVE-1 decision and its
> AMENDMENT A (2026-11-02 14:27–14:42) and his rulings recorded with them** (D-910 … D-912; migration 0057, handed over).
> A **#live** card — the seventh kind — is filed when he edits an OPEN #trade by hand (a comment, a field, a screenshot):
> the text he added, and what the save changed and pasted, read from the edit history; drawn under its trade; a draft
> («پیش‌نویس») until he touches it (P5). A sync, the guard, an automatic screenshot, a restore or a #plan never makes one.
> **Any card dragged UP onto an older one is drawn under it** — indented, smaller, with a connector, two levels of indent
> at most; a drag down is refused; where the two kinds already have a link (a plan's #analysis; a trade's plan, once)
> the drop sets it, every other pair is narrative; one press takes it out, with the deletion window's fifteen seconds.
> `day.md` carries the nesting as structure (a child's section quoted inside its parent's) and each #live with its
> event; the day review reaches it through the evening pack, which is `day.md`. **Still out:** a #live from anything
> but his own edit; a downward attach; reordering the day, beyond his own cards' move (FEED-MOVE-1, below); a #live on a
> #plan; a stored "draft" state; any statistic over #live cards.
>
> **His own cards move in their day's list, by the owner's FEED-MOVE-1 ruling of 2026-11-30 13:40** (D-1179 … D-1181, D-1184,
> D-1185; migration 0091). A #analysis, a #plan or a #note goes to another place in its own day — by a drag onto the gap between
> two cards, or from the card's «…» — **with its written time unchanged** and a faint out-of-time-order mark beside it; the
> cards drawn under it travel with it, a nested card is taken out first, one a trade or a result hangs under stays, and
> fifteen seconds undo it. The list and the read screen read that order; every figure, statistic and export reads the time.
> His own edit of the card's time or day lets the place go. **Still out:** reordering a #trade, #result, #live or #balance; a move across
> days; a move that rewrites a time; a move while a filter is on; the exports (`day.md`, the AI package) following his order;
> a user-configurable order.
>
> **The read screen, and three marks on his words, are in by the owner's READ-1 decision (2026-11-02) and its rulings**
> (D-913, D-914; migration 0058, handed over). A click on a card's surface opens it full-screen to READ — his text at
> reading size, his screenshots large, one quiet meta line (`#hashtag · HH:MM · symbol · ★ · tags`, and «N کارت متصل»
> when cards are drawn under it) — and the pencil still edits; «خواندن» in the card's «…» is the keyboard's way in.
> ←/→ and a swipe walk the day in the feed's order, a card's children right after it, each on its own screen and never
> inline; Esc and × give the page back where it was. A one-row bar at the foot sets **size (small · normal · large), one
> of three quiet colours, and bold** on the words he selected; the marks are stored beside the text, never in it, shown
> in the feed, carried by `day.md` (`**…**`, `[…]{.large .rust}`) and by a backup, and they follow the words through
> an edit. **Still out:** every other kind of formatting — lists, links, headings, fonts, alignment, toolbars in the
> form — so the fence's "rich-text editor" stays out beyond these three; a mark inside a scenario's block; a mark in
> the card form (it stays plain text).
>
> **A #note editor is in, by the owner's NOTE-1 decision (2026-11-10) and his NOTE-1A brief and plan-mode rulings of
> 2026-11-12** (D-964 … D-967; migration 0066, handed over). Opening a #note to write — new or existing — opens the
> journal's own editor instead of the card form's text box: two heading levels, bullet and numbered lists, quote and
> code blocks, a direction per paragraph (right to left, left to right), READ-1's three marks, and «تمام‌صفحه»; a
> screenshot still goes to the card's strip by Ctrl+V. What a paragraph is, is stored beside the text (`body_blocks`),
> never in it — the body stays plain, and a note never formatted is drawn byte for byte as before. The text autosaves on
> an interval (a setting of this browser, 30 s by default) and never writes a history row; Ctrl+S, Ctrl+Enter and
> closing each write one, for everything since the last. Ctrl+Z inside the editor is the text box's own undo; the
> fence's "undo history" (of saved cards) stays out. **Still out:** links, fonts, alignment, tables, nested lists, an
> image placed inside the text, the editor for any kind but #note, and formatting in any other kind's form.
>
> **A lesson library is in, by the owner's MENTOR-1 slot (2026-10-21) and his MENTOR-1A brief and plan-mode rulings of
> 2026-11-03** (D-916 … D-919; migration 0059, handed over). The spec's own fence (`HAMRAH_MENTOR_LIBRARY_SPEC.md` §2),
> written here for D-183's reason: *a lesson library enters scope, narrowly — owner-written lessons with a source,
> triggers and tags, plus an append-only log of when a lesson was shown and how he responded. A tip is a lesson shown by
> a fixed, deterministic rule. Tips never block, never contain trade advice (no entries, exits, sizes, directions), and
> never come from a model at display time.* **Amended by the owner's ruling of 2026-11-02** (MENTOR-1B): tips DO show
> while a position is open — the mentor's calm rotation only, never over a card, never during order entry, never
> triggered by the open trade's state (T10 weighted up is its one state-aware rule); a moment of the day (a loss, a
> mood, the budget…) is still dropped, not queued, while a position is open.
> - **IN (MENTOR-1A)**: «درس‌ها» on the rail — the journal's one library of lessons in his words, each with its mentor,
>   its kind of source and source, its triggers from a fixed registry of eleven codes (`shared/lessons/triggers.ts`, no
>   selection logic), strength or weakness (the spec's 21-Oct amendment, merged by his ruling), pinned or not, and a
>   status (active · draft · archived); filters by mentor, words, trigger and status; a form with a 280-character
>   counter; «تبدیل به درس» on a #note, an #analysis, a #result and a saved day-review answer, the lesson keeping that
>   source; a markdown import that writes drafts only, all or nothing, refusing an unknown trigger code at its line; the
>   suggested lessons — the spec's 23 and Jeff Holden's (SMB) 15 — bundled, in one press, as drafts. Both tables are in
>   a backup; the impressions' table is append-only in the schema.
> - **IN (MENTOR-1B + SMB7 items 2–3, D-921 …)**: a pure `selectTip` over the spec's rules and his rulings — ACTIVE
>   lessons only, «حداکثر نکته در روز» (0–5, 3) with the two stop moments passing it, «فاصلهٔ تکرار» (7), the 67 %
>   strength share, T2 the first tip ever (nothing until it is active), T10 first while a position is open; the day's
>   moments shown inline in the page (the day's top, under the #result of a loss or a planned win, a reviewed green day);
>   the mentor's rotation at random times in a small window in the screen's corner (Windows PowerShell's WPF, no
>   dependency), the rotation leaving the day's last tip to a moment; one-press «به‌دردبخور بود» / «الان نه» written to
>   the impression once; the day's useful tips in a side-column box; «نکته‌های امروز» frozen with the review (facts v13)
>   and in `day.md`; on «درس‌ها» this week's shown · useful · not-now counts and each lesson's shown · useful — **those
>   counts only, descriptive: no rate, no ranking, no per-lesson chart**; a settings block in this machine's `tips.json`.
> - **Still OUT**: tips on Telegram (nothing sends them); NEWS_WINDOW and WEEKLY_REVIEW firing (no "next release"
>   reading; no weekly review page); «درس‌هایی که این هفته فعال شدند» (a lesson keeps no activation time); a tip in the
>   guard strip, under the #trade card or in Q1's sticky foot; a strength-share setting; tags on a lesson (a third
>   table); deleting a lesson (1C's «discard», with its undo); «تبدیل به درس» on a #trade and its «درس: …» line; a
>   Settings list of mentors; a lesson drafted by Claude (1C); any statistic over lessons beyond the counts above; a
>   lesson made ACTIVE by anything but his press.
> - **IN (SMB7-A, SMB7 items 4 and 7a, D-927 …)**: three mistakes the journal reads off a closed #trade's own stored
>   facts and suggests in one press — CHASED (a fill beyond its built plan's level, on the late side, by more than K ×
>   ATR, PLAN-3's figures), EXITED_EARLY (a last close by hand short of the plan's target, or 1.5R, that the plan's BRK-2
>   stamp shows reached after he was out) and MOVED_STOP (the card's own red «گشاد شد» rows) — the existing ids, no new
>   one; derived on every read and stored nowhere, his press the ordinary tag save; «نه» remembered in this browser; and
>   «اشتباه‌های این روز», the side column's first box when a trade of the day carries one of the three, the day's useful
>   tips under it.
> - **Still OUT**: a chase or an early exit judged on a trade with no plan (no reading after its exit is stored); a
>   suggestion on an open trade; a tag applied without his press; a suggestion's answer in the journal file; R16's own
>   offer changed; the box on a window too narrow for the side column; any statistic over suggestions; SMB7 items 6 and
>   8 (the pre-market routine, the identity) — item 5, the context, is SMB7-B's, below.
> - **IN (SMB7-B, SMB7 item 5, D-934 … D-936; migration 0060, handed over)**: what the journal called «کانتکست» — the
>   day's call and its weight rows — is «ساختار» on every screen, in words only (no table, column or id renamed); and
>   Holden's five context questions under a #trade MetaTrader holds open, offered once as one calm row, opened only on
>   his press, one question per screen with «بله» / «خیر» / «نمی‌دانم» and the keys 1 / 2 / 3, skippable with one press,
>   never a dialog and not drawn while a dialog of the journal is open; his answers written once to the trade and
>   never changed, «نمی‌دانم» and a skip as such, one read-only line on the card, carried by `day.md`, the backup and
>   `v_trades_enriched` (empty for a trade never asked).
> - **Still OUT**: the questions on a #plan (his ruling) or a #live; asking after the close; a reminder or a tip about
>   them; any statistic over the answers (STATS-1's AMENDMENT F, deferred); a reworded question over old answers.
> - **IN (SMB7-C, SMB7 items 6 and 8, D-947 … D-950; migration 0062, handed over)**: «آیین پیش‌بازار» — a guided flow
>   through his MARKET_PREP stages, offered as one quiet row on today's tab and opened only on his press, never drawn
>   while a journal dialog is open, one step per screen with the keys 1 / 2 / 3 — reading the prep card (or, with none,
>   asking the three calls), a trend day's strength, the prep levels' «ساخت #plan», one mandatory No-Trade #note, the
>   morning card offered, five minutes' silence skippable; its completion ONE row per account and broker day, which
>   absorbs PREP-1's «تأیید پرپ» (the derived «پرپ انجام شد» is gone), in day.md, the backup and the account's delete
>   counts; his identity sentence and a 30-day one-setup challenge (off by default) per account in Settings, shown at
>   the flow's start and atop «آمار» — the challenge's one quiet line counted from the existing setup lock.
> - **Still OUT**: any statistic or analytics column over routine days (STATS-1 reads the table later); a reminder, tip or
>   alert about the routine or the challenge; anything that waits on the routine (never a gate); the routine in the
>   simulator; a reset of the challenge, or its line on the day page; MARKET_PREP's mood rule as a warning; R24 alerts or
>   the chart-closed checks of its §4.

> **The extra days are for structure, types and tests — not for features.** If a day finishes early,
> the answer is more tests and a review pass, never another feature. `scope-warden` enforces this.

### Phase 2 — approved, deferred, with a trigger

One feature has been approved for **after** this build closes: a fifth card kind, `#plan`, carrying a
position-size calculator and risk warnings. Its specification is `docs/specs/PHASE2_PLAN_CARD_SPEC.md`.

**Trigger: days 10–11 closed, plus one week of real journal use.** Not a date.

It is recorded here so that `scope-warden` treats it as *deferred and approved* rather than rejected —
and so that nobody builds it early. Until the trigger fires it is out of scope exactly like everything
in the OUT list, and "we have the budget now" is not the trigger.

Two things it does **not** unlock: any statistic computed across plans, and any broker integration.
Both remain OUT.

---

## 3. Data model

SQLite. `PRAGMA foreign_keys = ON` on every connection. Numbered, append-only migrations recorded in
`schema_migrations`.

```sql
CREATE TABLE accounts (
  id                    TEXT PRIMARY KEY,
  name                  TEXT NOT NULL,
  account_type          TEXT NOT NULL CHECK (account_type IN ('DEMO','LIVE','PROP')),
  broker                TEXT NOT NULL,
  currency              TEXT NOT NULL DEFAULT 'USD',
  opened_on             TEXT NOT NULL,             -- 'YYYY-MM-DD' local
  initial_balance_minor INTEGER NOT NULL,          -- integer cents, never a float
  created_at            TEXT NOT NULL,             -- ISO-8601 with offset
  updated_at            TEXT NOT NULL
);

CREATE TABLE cards (
  id            TEXT PRIMARY KEY,
  account_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day           TEXT NOT NULL,                     -- 'YYYY-MM-DD' LOCAL journal day
  kind          TEXT NOT NULL,
  occurred_at   TEXT NOT NULL,                     -- ISO-8601 with offset; auto on create, editable
  timeframe     TEXT,                              -- 'M1','M5','M15','M45','H1','H4','D1','W1'
  body          TEXT NOT NULL DEFAULT '',
  profit_minor  INTEGER,                           -- RESULT only
  loss_minor    INTEGER,                           -- RESULT only
  sort_index    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,

  CHECK (kind IN ('ANALYSIS','TRADE','RESULT','NOTE')),
  CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  -- The IS NOT NULL tests are load-bearing: a CHECK rejects a row only when it evaluates
  -- to FALSE, and `NULL >= 0` is NULL, so without them a RESULT card with NULL money
  -- columns is ACCEPTED. See ARCHITECTURE.md D-018.
  CHECK ( (kind =  'RESULT' AND profit_minor IS NOT NULL AND loss_minor IS NOT NULL
                            AND profit_minor >= 0 AND loss_minor >= 0)
       OR (kind <> 'RESULT' AND profit_minor IS NULL AND loss_minor IS NULL) ),
  CHECK ( kind IN ('ANALYSIS','TRADE') OR timeframe IS NULL )
);
CREATE INDEX idx_cards_account_day ON cards(account_id, day, sort_index);

CREATE TABLE card_images (
  id            TEXT PRIMARY KEY,
  card_id       TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  file_path     TEXT NOT NULL,                     -- relative to data/media/
  thumb_path    TEXT,                              -- relative; ~400px WebP
  original_name TEXT,
  mime_type     TEXT NOT NULL,
  byte_size     INTEGER NOT NULL,
  width         INTEGER,
  height        INTEGER,
  sort_index    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);
CREATE INDEX idx_images_card ON card_images(card_id, sort_index);
```

**Months and days are derived, not stored.** A month page is a query over `cards` for
`day LIKE 'YYYY-MM-%'`; the tabs are that month's calendar days, each flagged with its card count.
Do not create `months` or `days` tables.

**The hashtag is not a column.** `#analysis / #trade / #result / #note` is a fixed rendering of
`kind`, declared in the card-kind registry. Never stored, never typed by the user.

---

## 4. The balance rule

```
balance_after(account, t) = initial_balance_minor
                          + Σ profit_minor over RESULT cards with occurred_at <= t
                          − Σ loss_minor   over RESULT cards with occurred_at <= t
                          + Σ commission_minor + swap_minor, where recorded,
                                           over TRADE  cards with occurred_at <= t
```

*Amended 2026-10-08 (day 23B-1c), the owner's ruling R-b (`ARCHITECTURE.md` D-312):* a `#trade`'s own
commission and swap — money that left the account at the entry — count; a `#result`'s figure stays its exit
deal's net, and its own commission and swap are never added again. A cost nobody recorded is left out, never
read as zero. The terms live on the registry (`balanceTerms`), and one function prices every card.

- Computed in `server/domain/balance.ts` — a pure function. **Never a stored column.**
- Ordering is deterministic: `occurred_at`, then `sort_index`, then `id`. Without the tiebreakers the
  running column reorders itself between renders.
- The UI shows the current balance on the account/month header, and the running balance after each
  Result card in the day.
- Editing or deleting a Result card corrects every later balance automatically, because nothing was
  cached.
- Display formatting (`1,234.56 USD`) happens only at the UI edge. Everywhere else it is an integer.

---

## 5. Cascade and integrity rules

| Action | Must happen |
|---|---|
| Delete an account | all its cards and images — DB rows **and** files on disk; the confirmation names the real counts |
| Delete a card | **marked deleted, not removed** (14e, D-218): its image rows and files stay, so it can be restored with them; they go with its account |
| Delete one image | its row, its file, its thumbnail; siblings re-index |
| Edit a Result card | balances recompute for free (derived) |
| Change a card's day | it moves to that tab and re-indexes at the end |
| Any orphan row or file | is a bug — covered by an integration test |

---

## 6. Acceptance tests — the bar for "done"

**Unit** — money parsing at `.005` boundaries · running balance over a hand-computed fixture ·
`localDay()` correct at 01:00 Tehran, where the UTC date is still yesterday · deterministic
ordering with tied timestamps.

**Integration** (real temp SQLite) —
1. Deleting an account with 2 cards and 3 images leaves zero rows in all three tables **and** zero
   files under `data/media/`.
2. Deleting a card keeps exactly its own images — rows and files, for a restore — and touches nothing else (14e, D-218).
3. Editing a Result card's profit changes the derived balance by exactly the delta.
4. Every CHECK constraint demonstrably rejects the row it targets (e.g. `NOTE` with `profit_minor`).
5. Re-running migrations is a no-op.

**E2E** (Playwright, four flows) — paste a screenshot into a new card and save · edit that card ·
delete an account and confirm the cascade in the UI · add a Result card and see the balance move.

**Guard tests** — no float arithmetic on `_minor` identifiers · no `switch (kind)` outside the
card-kind registry.

Write every expected value **by hand first**, then make the code produce it.

---

## 7. Which skill to use, and when

| Moment | Skill |
|---|---|
| Schema, migrations, cascade, money, dates, media files | `local-data-layer` (project skill) |
| Before designing any screen — layout, colour, type, spacing, density | `ui-ux-pro-max`, `bencium-controlled-ux-designer` |
| Visual direction, so it doesn't read as a template | `frontend-design` |
| While writing components — hooks, effects, re-render cost | `react-best-practices` |
| Component APIs, variants, compound components | `composition-patterns` |
| Review pass on every screen before calling it done | `web-design-guidelines` |

Two subagents, both mandatory:
- **`scope-warden`** — reviews every plan before implementation. Binding.
- **`data-integrity-reviewer`** — reviews every diff touching schema, migrations, deletes, media, or
  the balance. Run it on a different model than the one that wrote the code.

---

## 8. Day plan (~10 days)

Every day ends with `pnpm verify` green and something demonstrable. If a day overruns, cut that day's
polish — never the next day's foundation.

| Day | Deliverable |
|---|---|
| **1** | Repo, tooling, `pnpm verify` pipeline, `shared/` Zod schemas, the card-kind registry skeleton, `ARCHITECTURE.md` §3 implemented as code |
| **2** | Schema + migrations + connection factory + repositories + the five integration tests |
| **3** | `server/domain` (money, balance, ordering, localDay) with unit tests; Hono routes; typed RPC client |
| **4** | Design system: tokens, dark theme, the primitives (Button, Field, Dialog, Toolbar, Card shell). Nothing invented after today. |
| **5** | Account setup screen; month page; day tabs with counts; month navigation |
| **6** | Card list rendering all four kinds read-only, entirely through the registry |
| **7** | Card authoring — the four forms, create/edit/delete, validation surfaced from the Zod schemas, delete confirmations with real counts · **plus D-045: the instant's date is editable, closing the write-once gap** |
| **8** | Images — `Ctrl+V` paste, drag-drop, picker, thumbnails, reorder, per-image delete with file cleanup |
| **9** | Interaction polish — keyboard map (incl. `Ctrl+Enter`), drafts that survive reload, empty and error states, `dir="auto"`, `web-design-guidelines` review pass · **plus the `listResultCards` registry leak: the query reads `affectsBalance` off the registry** |
| **10** | Playwright flows, guard tests, JSON backup/restore, both subagent reviews, `ARCHITECTURE.md` decision log finalised · **Jalali dates if hours remain** |
| **11** | Buffer. Exists on purpose — see below. |

**Day 8 is the day the app beats Telegram.** If days 1–7 slip, days 9–10 absorb it — never day 8.

### Amended 2026-09-10, after day 7

Three moves, made because day 9 was carrying its own scope plus two imports:

| Move | From → to | Why |
|---|---|---|
| **D-045** — the instant's date is write-once from the form | day 9 → **day 7** | This is correctness, not polish. A card created on the wrong day tab keeps that date, and `CardShell` shows only `HH:MM`, so nothing reveals it — ordering and the balance rail go silently wrong on back-filled days, which is most days. It also lives in `time.ts`, the file day 7 already had open. |
| **`listResultCards` hardcodes `kind = 'RESULT'`** (`server/repository/cards.ts`, pre-existing since day 3) | day 10 → **day 9** | It sits on the balance path and day 10 is the most compressed day. It also breaks §9's second completion criterion outright: a fifth kind with `affectsBalance: true` needs that query changed, so "one folder plus one migration" is not currently true. |
| **Jalali dates** | day 9 → **day 10, if hours remain** | The only day-9 item that is neither correctness nor daily-logging speed. |

**Day 11 is a real buffer, not a slip.** `CLAUDE.md` orders the priorities
*maintainability → correctness → usability → delivery speed*, and delivery speed is last. If day 9
or 10 will not fit, the answer is day 11 — never dropping a correctness item to protect a date. The
ten-day figure was an estimate; only the §2 scope fence is fixed, and it has not moved.

### Amended 2026-09-12, after day 9

Two moves, and one credit.

| Move | From → to | Why |
|---|---|---|
| **`web-design-guidelines` remediation** — the review pass itself ran on day 9 as planned; acting on most of what it found did not | day 9 → **day 10** | Day 9's scope, once the audits were done, measured ~13 h against 8. The pass was run in parallel with the build rather than cut, so it produced a **file:line punch list** (`docs/history/DAY10_PUNCH_LIST.md`) instead of the line "do a review pass". Everything it found that was *correctness* — a drop handler that navigated the browser away and destroyed an unsaved card, day tabs that went keyboard-dead after a month change, dialogs that dropped focus on close — was fixed on day 9. What moved is the polish tier. |
| **Jalali dates** | day 10 → **day 11, if hours remain** | Displaced by the row above. Unchanged in status: still the only item that is neither correctness nor daily-logging speed, and still the first thing to go. |
| **Guard tests** *(credit, not a move)* | day 10 → **done on day 9** | Day 10's "guard tests" line is largely discharged: the kind-literal AST guard (D-062) and the `affectsBalance` registry guards (D-063) shipped today. Roughly what the punch list costs day 10, so the day is close to a wash. |

**The day-11 buffer is now spent.** It was 8 h; days 7 and 8 took 3.5 h of it, and day 9 took the
rest. Days 10 and 11 carry the remaining work with no slack for a fourth review overrun. `CLAUDE.md`
orders delivery speed last, so the answer if day 10 overruns is a twelfth day — recorded here now
rather than discovered at hour 10.

### Amended 2026-09-12, after day 10

Day 10 delivered the data-safety half of its brief and **moved the whole polish tier to day 11**.
The split was decided in the plan, before the build, rather than discovered at hour ten.

**Shipped on day 10** — cleanup verified (below), backup and restore, the `/api/health`
precondition, `data-integrity-reviewer` and its fixes, and the two Bucket A items that are not
cosmetic: M10 (a six-figure balance clipped by a fixed rail — a truncated balance is a wrong
balance on screen) and M1 (control borders at 1.22:1, on the form he uses daily).

| Moved to day 11 | Why |
|---|---|
| Bucket A, the remaining **14** items | Polish. Everything correctness-shaped in that bucket shipped on day 10. |
| Bucket B, ranked **B3 → B1 → B2 → B5** by `scope-warden` | B3 and B1 are broken keyboard paths, B2 is the paste feature's only non-visual feedback, B5 is daily friction. B5 is the marginal one and slips first. |
| `web-design-guidelines` closing pass | Nothing to close over until the punch list is worked. |
| `ARCHITECTURE.md` §1–§5 whole-file coherence read | Day 10's own decisions were appended on day 10 (D-071–D-077); the coherence read is a separate job. |

**B4, B6, B7 and Jalali dates go to day 12, or are dropped.** Jalali has now been deferred three
times, which is the answer: it is genuinely the first thing to go.

**Why the hand-off in §9 happened at the end of day 10 rather than after the punch list.** The
completion criterion has never been executed by the person it was written for, and whatever that
session turns up outranks everything left in Bucket B — so running it *before* day 11 is what lets
day 11 be ranked by use instead of by review.

**Day 10 ran to roughly 9 h against a planned 8.75.** The review slot was budgeted at 2.0 h from
days 7–9 actuals rather than the 0.5 h those three days each assumed, and for the first time it
was close to right: `data-integrity-reviewer` returned PASS with two MODERATEs, both fixed the
same day. That is the first day in four that did not lose an hour to an underestimated review.

**The 68 test accounts were cleared through the UI before day 10 started**, and the end state was
asserted: `accounts` 1, `cards` 0, `card_images` 0, and `data/media/` empty of all 14 files. That
is acceptance test 1 (§6) executed against real data and a real cascade, which no fixture can do.
Day 8's file cleanup is proven. The restore half was then proven the same way — a scratch account
with two pasted screenshots, backed up, deleted, restored and deleted again, through the UI,
against the real journal, with the files checked on disk at every step.

### Phase 2 — split into four sessions, 2026-09-12, before the build

Phase 2's trigger fired: days 1–10 closed and the owner back-filled real `#trade` cards by hand,
which produced Part 2 of `docs/specs/PHASE2_PLAN_CARD_SPEC.md`. The brief named seven items as "today". Planned
honestly they measured **20.0 h of build** against an 8-hour day, so `scope-warden` split them. The
split was decided **in the plan, before any code**, which is the point of recording it here.

| session | contents | h |
|---|---|---|
| **11a** ✅ | 24-hour time · the float guard · `shared/price.ts` · `shared/risk.ts` · the §11 recomputation table | 7.0 |
| **11b** ✅ | `instruments` · migrations 0002 and 0003 (the `cards` rebuild) · row schema + repository · `#trade`'s payload schema | 9.0 |
| 11b′ | the live risk form on `#trade` · the `targetTouched` ruling | ~3.5 |
| 11c | `#plan` · two new registry fields · open plans · "Record the trade" · `TradeView`'s saved-risk display | ~9.25 |
| 11d | the three warnings (`accounts.standard_risk_pct`, `cards.warnings_fired`, `checkPlan`) | TBD |

**11a is deliberately the only session that touches no schema**, and therefore the only one needing
no `data-integrity-reviewer` pass — the slot that cost four of the last five days an hour each. It is
also the foundation: nothing else can be built safely until the calculator's hand-computed table is
green.

Three rulings worth keeping:

- **The warnings (Part 1 §6) are in phase 2 but not in 11a–11c.** `RR_BELOW_MIN` is the one his data
  says matters most — median planned R:R 1.00 against his own 2R rule, broken on 20 of 25 trades —
  and it is meaningless until R:R is on screen, which is an 11b output. A scheduling deferral under
  foundation order, not a scope cut.
- **11b at ~10.0 h is the item at risk.** It carries the table rebuild *and* a live-recompute form.
  If it runs long the answer is splitting it again, never shortening the reviewer's pass.
- **Moving the migration forward into 11a was rejected**, so that the riskiest diff gets the reviewer
  on a session with nothing else competing for it.

### Amended 2026-09-12, after 11b — the split that §8 said to make

Planned honestly, 11b measured **12.5 h** against its 10.0. The line above already said what to do —
*"if it runs long the answer is splitting it again, never shortening the reviewer's pass"* — and
`scope-warden` drew the cut at the schema/UI boundary, **in the plan, before any code**. 11b closed
the schema; the live risk form is 11b′.

Three things it also ruled, all of which held:

- **The reviewer's slot went 1.5 → 2.0 h**, from days 7–10 actuals, on the highest-risk diff the
  project has had. It came back PASS with three MODERATEs and no SEVERE; two were fixed the same
  session (the untested row-copy, and a scaled price with no instrument to scale it), and the third
  is inert until 11c can write the column (D-091).
- **`GET /api/instruments` in, §15's editing dialog out** — §8's 11b line names the table, not the
  dialog. Unscheduled, not cut.
- **The stop-side CHECK is not creep**: D-082 recorded it as the design, and a CHECK cannot be
  `ALTER`ed in, so this rebuild was the only chance to add it before a second one.

**What actually cost the time was not the migration.** It was two discoveries neither the brief nor
the plan contained: a live `node --watch` applied the migration to the real journal the moment the
file was saved (D-089), and the rebuild had never been tested against a non-empty table (§7). Both
came from looking rather than from planning, which is the fourth session running that this has been
true — see §7's banner.

**Two premises in the brief turned out to be false, and both cost hours rather than minutes.** The
float guard §6 has claimed since day 1 did not exist, so it was written rather than extended (D-080).
And §3's recipe step 3 — "widen the `kind` CHECK constraint in a new migration" — is not a one-liner:
SQLite cannot `ALTER` a CHECK, so 11b must rebuild the `cards` table, and `DROP TABLE cards` under
`PRAGMA foreign_keys = ON` would **cascade-delete every image row**. See the note added to §3's recipe.

### Amended 2026-09-12, after 11c — the split §8 said to make, made again

The brief asked for 11b′ **and** 11c in one session. Planned honestly they measured **14.15 h**
against an 8-hour day, so `scope-warden` cut them, **in the plan, before any code** — the third
session running that this has happened, and the third time the cut was drawn at a seam the plan
could name rather than at the point the day ran out.

| session | contents | h |
|---|---|---|
| 11a ✅ | 24-hour time · the float guard · `shared/price.ts` · `shared/risk.ts` · the §11 recomputation table | 7.0 |
| 11b ✅ | `instruments` · migrations 0002 and 0003 · row schema + repository · `#trade`'s payload schema | 12.5 |
| **11c** ✅ | the live risk form on `#trade` (11b′) · `#plan` as the fifth kind · the read-out · the saved-position line · the `targetTouched` ruling | ~9 |
| 11c′ | the linkage: `from_plan_card_id` on `#trade`'s schema · D-091's enforcement · "Record the trade" · the open-plans list · migration 0004's index · the scratch calculator (Part 4 §18) | TBD |
| 11d | the three warnings (`accounts.standard_risk_pct`, `cards.warnings_fired`, `checkPlan`) | TBD |

**The seam is provable, not convenient**, which is why it was allowed. While `TradePayloadSchema`
does not declare `from_plan_card_id`, D-015's rule forces the column NULL on every row — so D-091
stays exactly as inert as it was, by a rule already in `shared/schemas/card.ts` rather than by
nobody happening to write the column. `trade.test.ts` and `plan.test.ts` assert the absence, so the
session that adds the field sees a red test at the moment the enforcement becomes its job.

Three things that did not go to plan:

- **`scope-warden` corrected the design, not just the size.** The registry field 11c had planned
  (naming the kind "Record the trade" creates) is *linkage infrastructure*, so it moved with the
  linkage. 11c therefore added **zero** new registry fields, against this section's earlier
  prediction of two. The prediction was a scheduling note; it was wrong about which session.
- **Migration 0004's index was deferred with the query it serves.** 0002 and 0003 did **not** index
  `from_plan_card_id` — confirmed, not assumed — so the open-plans join would be a full scan. An
  index needs no table rebuild, so it is cheap whenever; landing it a session ahead of its only
  caller is not.
- **The browser found a defect again** (D-097), for the sixth session running. Budgeted for, and it
  still cost the time it cost. See §7's banner in `ARCHITECTURE.md`.

### Amended 2026-09-13, after 11c′ — the linkage split at the data/UI seam

The brief for 11c′ named eight items. Planned honestly they measured **14.5 h**, or 13.0 h with the scratch
calculator cut. `scope-warden` cut twice, **in the plan, before any code**, which makes four sessions
running:

- **The calculator first.** It is the brief's own first cut.
- **Then the seam between data and UI**, for the same reason 11b/11b′ used it. With the column
  writable and nothing in the UI writing it, every rule is still provable by integration tests.

| session | contents | h |
|---|---|---|
| **11c′** ✅ | the DOM round-trip e2e spec · the absence-as-zero guard · `from_plan_card_id` declared, write-once · `linkedFrom` · D-091 enforced in the repository · restore ordering + backup link validation · `listOpenPlans` + route · migration 0004 + its query-plan test | ~10 |
| 11c″ | "Record the trade" (a linked `#trade` seeded from the plan) · the open-plans list UI · the plan → trade e2e · the scratch calculator (Part 4 §18) | ~4.5 |
| 11d | the lightbox + click-to-open (`docs/specs/PHASE2_CARD_INTERACTION_SPEC.md`) · the three warnings | TBD |

**This also splits "Done means".** 11c′ proves the link is correct, enforced, restorable and indexed.
11c″ makes it something he presses.

Three things found that the brief did not contain:

- **A valid backup would have become unrestorable** the day the button shipped. Cards restore in
  serialisation order, the self-FK is checked immediately, and a trade can sort before its plan.
  This was found while reading `restore.ts` during planning, and fixed before the link could be written (D-106).
- **The guard found real hits, not only D-102's shape.**
  - Two were on the balance path, a null silently worth zero. It now throws (D-108).
  - One was a genuine silent 0% plan when the Risk % box was left empty (D-109).
- **Not fixed, recorded for 11c″.** On a new `#plan` or `#trade` the Symbol box *shows* the first instrument, but a
  card whose position controls were never touched saves `symbol` NULL (D-101 records only what he did).
  Reopened, it reads `—`. Nothing he chose is lost, but what the form displayed at save and what came
  back differ. The button session touches exactly this form, so it is the place to decide whether the
  default should be shown blank.

### Amended 2026-09-13, after 11c″ — the plan becomes something he presses

Planned at **5.75 h** against this section's ~4.5 — the Symbol defect (~1 h) joined the brief after
that estimate. `scope-warden` approved it with cuts, ruled the day well under budget, and said not to
fill it; the slack went to the `data-integrity-reviewer` pass it recommended and to splitting the files
this session was growing (D-119), not to scope. Hours were not separately timed, so no actual is
claimed here.

| session | contents | h |
|---|---|---|
| **11c″** ✅ | the Symbol box shows what it writes (D-114) · "Record the trade" (D-115, D-116) · the open-plans strip (D-117) · the scratch calculator (D-118) · three files split (D-119) · the §7 standing rule | 5.75 planned |
| 11d | the lightbox and click-to-open (`docs/specs/PHASE2_CARD_INTERACTION_SPEC.md`) — one interaction model, built together | TBD |
| 11e | the three warnings (risk over threshold, R:R under threshold, `warnings_fired`) | TBD |
| unscheduled | D-120: Direction / Risk % defaults displayed on an untouched plan — needs design first | — |

Three things found that the brief did not contain:

- **Migration 0004 had already been applied to the real journal** — `applied_at 2026-09-13T12:09:09Z`,
  three minutes after 11c′'s commit, so a `pnpm dev` ran after that commit. The brief expected this
  session to apply it. Verified unchanged: 1 account · 4 cards · 4 image rows · 8 media files ·
  migrations 0001–0004 · `foreign_key_check` clean · `idx_cards_from_plan` present. The backup
  (`backup-20260913T121418Z`) was therefore taken *after* 0004 rather than before it. The migration is
  index-only, so no row could have moved — but the order asked for is not the order that happened, and
  that is written here rather than smoothed over.
- **The plan card has no footer.** Edit and Delete sit in `CardShell`'s header slot (D-040), so the
  button went beside them there.
- **The Symbol defect has a twin that stays** (D-120), deferred by ruling rather than missed.
- **`data-integrity-reviewer` failed the first cut** — after `pnpm verify` had passed it. SEVERE: a
  trade with a volume and no stop stored a 1.00% risk its own read-out said could not be computed,
  reachable through the new button from a plan saved without a stop (D-121). MODERATE: a draft saved
  before this build would have given a words-only plan a position on restore (D-122). Both fixed the
  same session with their tests run red first. The pass was optional under rule 16; `scope-warden`
  recommended it anyway because every earlier defect of this shape was found the same way.

### Amended 2026-09-13, after 11d — the screen and the row made to agree, then the viewer

Planned at **~10.75 h** (Part A 5.75, Part B 4.0, review and documents 1.0). `scope-warden` approved it with
no cuts, named A1 as the item most likely to overrun and set its checkpoint; A1 landed inside it, so the
A/B seam was not used and Part B shipped this session. Hours were not separately timed; no actual is claimed.

| session | contents | h |
|---|---|---|
| **11d** ✅ | the display-vs-record guard (D-123) · open plans are positions (D-124) · D-120 closed (D-125) · Risk amount holds the request (D-126) · money snaps to a basis point (D-127) · the save chord leaves the box (D-128) · account size and the hint (D-129) · the screenshot viewer (D-130) · click-to-open (D-131) · keys ignored under any dialog (D-132) · the rail collapses (D-133) · mode travels with risk (D-134) | ~10.75 planned |
| 11e | the three warnings (risk over threshold, R:R under threshold, `warnings_fired`) and the margin check below | TBD |
| unscheduled | a `CHECK` tying `risk_input_mode` to `risk_pct_bp` (D-134) · storing typed risk money, if snapping proves wrong in use (D-127) · the order two back-to-back pastes are stored in | — |

What the brief did not contain:

- **Two premises did not match the repo, and the repo won.** The "empty image column" was the balance rail
  (D-133). The day-10 punch list's B1 and B3 keyboard paths the spec asks to re-check **were never built** —
  no `#day-panel`, no `aria-disabled` in `ImageStrip` — so the paths that do exist were protected instead,
  and those two items remain open in `docs/history/DAY10_PUNCH_LIST.md`.
- **A1 found a defect the addendum did not list**: money that is not a whole basis point cannot be recorded.
  The owner ruled for snapping on leaving the box. That ruling also removed a draft field `scope-warden`
  had approved (`riskBudgetMinor`): once the box always shows the recorded request after it is left, sizing
  from the percentage already agrees with it.
- **D-120 was not only a plan's.** A words-only `#trade` displayed `Long` and saved nothing too.
- **The owner ruled twice on Part B**: the Edit button is the keyboard opener, not a new timestamp control
  (D-131); the rail collapses where a row has no balance (D-133).
- **`data-integrity-reviewer` failed the first cut** — SEVERE on the `Ctrl+Enter` path — after the new guard
  was green. The third build in a row it has failed on a money or risk path. Its second pass returned
  **PASS** and found one older defect worth fixing on the way out — two save chords during a slow save
  wrote two cards (D-135) — and one it was right to leave recorded rather than patched in passing: a
  partial `PATCH` can store a risk mode with no risk (D-134), whose guard must first check the real
  journal for rows that already break it.
- **Margin, recorded not built** (the brief's instruction): a 1.00 stop on gold sizes ~0.99 lot on a 10k
  account, about $435k notional that the account cannot open. That is margin, not risk, and belongs with
  11e's warnings.
- **Files over the ~250-line rule, grown not created**: `risk/recompute.ts` (290 → 310), `risk/RiskFields.tsx`
  (293 → 312), `server/repository/cards.ts` (330 → 361) and `CardFormFrame.tsx` (364 → 396, D-128 and
  D-135 with their comments) were each already over it before this session; each grew by what this work
  needed. Splitting them is a D-119-shaped job for a session that has room for it, not one done in passing. `design:ux-copy` and `design:accessibility-review` are not installed
  skills; the copy was checked against the parser and the interaction against `ui-ux-pro-max` instead.

### Amended 2026-09-15, after 11e — the warnings, the paste order, and two cuts said out loud

The brief measured over a day. Planned at **16.0 h** uncut. `scope-warden` approved **11.5 h** with three cuts,
**in the plan, before any code**, following the brief's own cutting order.

| session | contents | h |
|---|---|---|
| **11e** ✅ | paste order fixed at the paste, plus the save-while-decoding loss (D-137) · account thresholds, migration 0005 (D-138) · the update schema's hidden defaults (D-139) · warnings: advice on a plan, a mark on a trade, never stored and never blocking (D-140) · the 250-line ratchet (D-141) · `risk_pct_bp` documented as intent | 11.5 planned |
| unscheduled | marks on saved cards and the open-plans strip (B-e, cut: statistics groundwork before its trigger) · margin: `accounts.leverage` and "this size needs more margin than the account has" (B6, cut first) | — |

What the brief did not contain:

- **The paste race was not on the server.** The server's `MAX+1` read and insert are one synchronous tick. The
  flake was the client appending each paste on thumbnail completion, and the same seam silently dropped a
  screenshot saved by `Ctrl+Enter` mid-decode. The owner ruled for the client fix and no server index.
- **R:R is hundredths in this codebase**, so the column is `rr_min_hundredths` (owner's ruling).
- **Zod 4 applies defaults inside `.partial()`.** Every account `PATCH` had been resetting `currency` to USD.
  It would have erased the new thresholds on the first rename (D-139).
- **Six files over 250 lines, not four.**
- **`balance_at_plan_minor` on older rows**, checked read-only on the real journal: all 7 plans populated, and 2
  of 5 trades NULL. Both predate 0002 and carry no position at all, so nothing on them can warn.
- **`pnpm dev` was running at session start.** It was stopped and the ports confirmed clear before 0005 existed (D-089).
- `design:ux-copy` and `design:accessibility-review` still do not load. `ui-ux-pro-max` substituted for both.
- **`data-integrity-reviewer` returned PASS**, the first time in four builds that its first pass did not fail. Two
  MODERATEs were fixed the same session, each red first:
  - The card update schema carried D-139's defect.
  - A paste during an upload was shown and then dropped.
  
  One NOTE was fixed too: a suggested target could print below the floor. The rest are recorded in
  ARCHITECTURE.md §7, and none can store a wrong number (D-142).

### Phase 3 — Farsi, right to left, and Radix primitives: closed 2026-09-15, after 12b-3, with a named remainder

`docs/specs/PHASE3_LOCALIZATION_AND_UI_SPEC.md` planned ~25 h in three seams. It took four sessions, each cut by `scope-warden`
**in the plan, before any code**. Hours were not separately timed, so no actual is claimed.

| session | contents |
|---|---|
| **12a** ✅ | the logical-property guard (D-143) · the digits guard (D-144) · the language preference, Farsi by default, one value for `<html dir>` and Radix (D-145) · the English test pin (D-146) · Radix Tabs, closing B1 (D-147) · B3 (D-148) |
| **12b** ✅ | `readForm` throws rather than skipping (D-151) · locale pairs and parity (D-152) · the `e2e-rtl` project (D-153) · the literal-text rule with its ratchet, 35 files (D-154) · number boxes `dir="ltr"` and isolated figures (D-155) |
| **12b-2** ✅ | the owner's copy review before any code (D-162) · `useWords` (D-163) · Farsi refusals for price, volume and percentage (D-164) · the month page, cards and risk in Farsi · ratchet 35 → 15 |
| **12b-3** ✅ | accounts, backup and restore, screenshots and the viewer, the calculator, open plans, `#note`/`#result` · client-written refusals in both languages (D-168) · the language control (D-169) · direction asserted where it matters (D-173) · ratchet 15 → **1** |

**What phase 3 delivered.** Every screen he uses daily reads in the approved Farsi, right to left, with Latin digits
and figures that read as MetaTrader prints them; the language changes with one control. Five guards hold it:
logical properties, locale digits, key parity, literal text, and the whole e2e suite run a second time right to left.

**What it deliberately did not, and where each went:**

| item | spec | went to |
|---|---|---|
| Radix Select for Symbol and Direction | §12 | **13a** (D-149; phase 4 Part E) |
| Jalali as a secondary label | §10–§11 | **13a** (D-161 settles its script) |
| `←`/`→` glyphs and the viewer's arrow keys following visual order | §6 | **13a** |
| the polish pass on `tokens.css` and the six components | §14 | **phase 4**, themes and chrome |
| the not-found screen and the browser tab title (`App.tsx`, `main.tsx`) | §8 | **the 12b-3 remainder** (D-167) — the one file left on the allow-list |
| a spec walking every screen in Farsi | — | **after 13a** (D-167) |
| server- and shared-origin refusals in Farsi | §8 | **stays English** until D-159's trigger fires |
| the sentence-literal scan over `.ts` helpers | — | **not built** (D-160); 12b-3 closed the six known holes by hand (D-168) |
| replacing `design/Dialog.tsx` | §12 | **not needed** — the spec's condition (a demonstrated gain) was never met |
| a true Jalali calendar | §11 | **out**, with its own trigger |

**No new feature was added.** The language control is spec §15.2's, not a feature (D-158, D-169).

### Phase 4 — the shell: closed 2026-09-16, after 13c, with two items named and unbuilt

`docs/specs/PHASE4_SHELL_AND_POLISH_SPEC.md` planned ~26 h in three seams. It took four sessions, each cut by `scope-warden`
in the plan, before any code. As in phase 3, hours were not separately timed, so no actual is claimed.

| session | contents |
|---|---|
| **13a** ✅ | the 600px column (D-176) · the position block, chosen by the owner from three (D-177) · the day strip as a grid (D-178) · arrows that follow the screen (D-180) · Jalali beside the Gregorian (D-181) |
| **13b** ✅ | `tokens.test.ts` over both palettes, before the palette (D-184) · the light theme (D-183) · semantic tokens out of the components (D-185) · the theme preference (D-186) · both preferences and the mark in every toolbar (D-187) · the account-button race (D-188) |
| **13b-2** ✅ | Radix Select for Symbol and Direction, the untouched-Direction rule asserted against it (D-190, D-191) · five of §7's native-feel items (D-192) · the unanchored ignore pattern (D-193) |
| **13c** ✅ | the server serves the built app (D-194) · started hidden at logon, no watcher, same port as dev (D-195) · the data root as a setting, default proven (D-196) · the manifest and icons (D-197) · a service worker that caches nothing, installability checked in Chrome 152 (D-198) · `data-e2e/` reset per run (D-199) · failure traces kept, patterns anchored (D-200) |

**What phase 4 delivered.** He opens the journal from an icon, in its own window, on a server that started at
logon, with no terminal — once he has done the three steps in `scripts/README.md`. It reads in one 600px column with
risk and R:R where the eye lands, in dark or light, with the theme and language beside each other in every toolbar,
and Symbol and Direction are real styled controls. The browser caches nothing of it, and his data is where it was.

**What it deliberately did not, and where each went:**

| item | spec | went to |
|---|---|---|
| **motion** — dialog open, tab change, a card arriving after save | §7 (rows 7–8) | **remaining, approved, gate: the week** (D-201, `docs/specs/PHASE5_BEFORE_MT5_SPEC.md` §6): ~1.5 h. The tokens and the reduced-motion rule landed in 13b; the uses did not |
| **skeletons** instead of loading words, delayed ~180 ms | §8 | **remaining, approved, gate: the week** (D-201, `docs/specs/PHASE5_BEFORE_MT5_SPEC.md` §6): ~2.5 h. The loading words are unchanged |
| offline caching | §10 | **out**, and guarded (D-198) |
| a navigation-only offline fallback in the worker | §6.2 | **not needed** — Chrome 152 offered the install without a fetch handler (D-198) |
| Tailwind, shadcn, a true Jalali calendar, MetaTrader, statistics, a `cards` rebuild | §10 | **out**, unchanged |

**Remaining — PHASE4 §7 motion and §8 skeletons, ~4 h, for one short session.** Already approved. **Gate: the week**
(`docs/specs/PHASE5_BEFORE_MT5_SPEC.md` §6): the week says which loads actually feel slow. *(This said "no usage trigger is
needed" until 2026-09-17; PHASE5 set the gate and the two disagreed — `docs/history/CLAIMS_AUDIT.md` D.)* The designs are in D-201. The rule that governs it is the brief's: *if adding
motion requires changing a test's waits, the motion is too slow.*

**No feature was added, and none was removed to make the column fit** (§3, §10).

### 14 — before the first week of real use, 2026-09-16

The last building session before a week of real trading, for three items from
`docs/specs/TRADING_MATH_AUDIT_AND_PLACEMENT.md` that protect the account during exactly that week, and one guard. Its rule:
**nothing in it reads the outcome of a closed trade.**

| item | what | decision |
|---|---|---|
| §0 | `pnpm db:reset` refuses the real journal unless its full path is typed at a terminal | D-202 |
| §1 | break-even win rate beside the R:R — plan form, calculator, saved plan; not on a trade | D-203 |
| §2 | risk in open plans — the strip, and the plan form while he types | D-204 |
| §3 | a daily loss limit per account (migration 0006, seeded 3.00%) — the day, and a new plan written today | D-205 |

`scope-warden` approved with one cut (a live "N of M counted" in the strip; the caveat is in a fixed line instead).
Motion and skeletons stay unbuilt (D-201). **Next is not building**: a week of use, then `SPEC.md` §9's timed day.

### 14b — copy a plan into MetaTrader, 2026-09-16

The first finding from real use: he retyped a plan's numbers into MT5 by hand. A saved plan's size, entry, stop and
target now copy with one click each, as the plain number in the row (D-207). `scope-warden` approved it with no
cuts. The icon is drawn over the figure's label while the figure is hovered, because the ledger had no room beside
it; that was the owner's choice.

### 14c – 14g, 15 and 15b — the first real week's findings, then the audit, 2026-09-16 to 2026-09-17

*Brought up to date on 15b. The log stopped at 14b for five sessions; that is a stale record, not stale work
(`docs/history/CLAIMS_AUDIT.md` D).*

| session | contents | decisions |
|---|---|---|
| **14c** ✅ | a card folds to its header and one line · the fold preference · "Now" puts the time box back on the clock | D-208–D-211 |
| **14d** ✅ | the journal backs itself up with the first change of each day · seven kept · the backup list and restore from any of them · `trigger` in `journal.json` | D-212–D-216 |
| **14e** ✅ | copy icons on `#trade` · a deleted card is marked, not removed (migration 0007) and can be restored whole · its named omissions | D-217–D-219 |
| **14f** ✅ | a rule's answer is within, broken or unchecked · the day's trade/result tally · the kept-rule tone · the `#result` form asks for the net figure | D-220–D-223 |
| **14g** ✅ | a deleted card can be destroyed, from its deleted row only · the dialog states what goes with it · the storage read-out | D-224–D-226 |
| **15** ✅ | `docs/specs/PHASE5_BEFORE_MT5_SPEC.md` §1 answered: `ADD COLUMN` can carry a cross-column CHECK, held by a test · `docs/history/CLAIMS_AUDIT.md` | D-227 |
| **15b** ✅ | documents only: the audit's rulings applied — MT5 Amendment 2 §13.1.1 reached the repo · the advisory-only rule given one home · the ticket index versus soft delete ruled · the result→trade link gated · the streak table corrected · the `.sql` banner narrowed · this log. Then the owner's follow-up rulings: 0002 left unedited, and §3's rebuild banner corrected · the ticket namespaced (`ORDER`/`POSITION`/`DEAL`), unique per kind · the read-only guard built first | D-228–D-235 |
| **16** ✅ | the MetaTrader phase begins, no card filled: the read-only guard first, proven red · the connector ported into `connector/` (no demo gate, no credentials, never starts a terminal) · `GET /api/terminal`, optional by construction · `#/terminal` lists pending orders and open positions, read-only, linked from nowhere · the `App.tsx` literal remainder, with the ratchet's empty-list defect fixed by ruling. Then the owner's rulings for the fill: the journal account is bound to one broker account and a mismatch **refuses** · the connector starts at logon, never from a button | D-236–D-245 |
| **17** ✅ | the day view he uses: the balance and the day's controls stay on screen · the picker moved to the top of the day (the card is still filed at its end) · a day always opens folded and the preference is gone · **a delete is a 15-second window with a countdown, then the card is destroyed — the owner's reversal of 14g §1 for the common case, recorded with both arguments** · a selection in the deleted-cards view · the e2e API stopped running under a file watcher | D-246–D-250 |

**Removed on 15b: the "next" row under 11e** that named Day-10 B1 and B3. Both were **done on 12a** (D-147,
D-148; the 12a row below says so). The row was never struck, and on 2026-09-17 it put a 2.5-hour line for finished
work into `docs/specs/PHASE5_BEFORE_MT5_SPEC.md` §3 — a stale record that made finished work look pending.

### A recurring defect class — read before touching dates

`day` and `occurred_at` are **independent**. Neither is ever derived from the other. This has been
got wrong three times, in three different disguises: D-024 (the stated rationale was backwards),
D-026 (lexicographic comparison of an offset-bearing string), D-045 (the instant dated from the
day tab). Any code that computes one from the other is wrong until proven otherwise.

---

## 9. Definition of done

Hamidreza can log a full trading day — two analyses with screenshots, a trade, a result, a note —
**faster than he can in Telegram**, and reopen it a week later with every image and number intact.

And: **adding a fifth card kind takes under an hour**, touching one folder plus one migration.

Those two sentences are the completion criteria. Not coverage, not feature count.

### The second criterion, measured on 11c — and the caveat, written as it happened

`#plan` was the first real exercise of it. **It passed**: seven files, no migration (0002 had already
widened the `kind` CHECK), nothing under `server/` touched, and the 218 integration tests green without
an edit.

**But "one folder" was "one folder plus a token".** Six of the seven files were the kind's own —
`shared/card-kinds/{types,plan,index}.ts` and `client/features/cards/kinds/{plan/Form,plan/View,index}` —
and the seventh was an accent colour in `client/design/tokens.css`. That is arguably correct, since design
tokens belong in the design system, but a round number should not stand in for what actually happened.
The honest statement of the criterion is: **one kind folder, one line in each registry index, and one
design token — plus a migration only when the `kind` CHECK has not already been widened.**

Two predictions were made in advance and are recorded beside what happened:

- **Test churn from inserting `PLAN` at index 1** was predicted at ~8 lines in `keymap.test.ts` and ~15
  digit presses in the keyboard e2e spec. The actual was **8 and 6**. That churn is the price of an
  ordering choice (D-092), not of the recipe.
- **Registry fields.** §8 predicted 11c would add two. `scope-warden` **removed** both instead, ruling
  that the one naming what "Record the trade" creates was linkage infrastructure. It landed on 11c′ as
  `linkedFrom` (D-103), with the linkage it serves.
