# HAMRAH-PLAN — a plan as text

A block is copied from a chat and pasted on today's page (Ctrl+V), or written to the plan folder as a file. It fills a new
#plan. **It saves nothing and sends nothing.**

A program or a chat writes blocks by this document. The journal reads them with `plan-block.ts`; a test reads this file's two
examples with it.

## Shape

- The header, `HAMRAH-PLAN` and a version, is alone on its line. `END` is alone on the last line.
- Between them: one `key: value` on each line. Blank lines are skipped. Text outside the block is not read.
- One block in a text. The whole text is at most 8 KiB (UTF-8).
- **Whole or nothing.** One line that cannot be read refuses the block, and the refusal names the line.
- Values are plain ASCII, digits `0`–`9` and a decimal point. Only `note` and `structural_cancel_reason` may hold other letters;
  neither may hold a control character or a direction mark.
- A key is given once, except `note`.
- No figure is converted, guessed or rounded.

## Version 1

```
HAMRAH-PLAN 1
symbol: XAUUSD
side: LONG
entry: 3611.00
stop: 3606.60
target: 3615.40
structural_cancel: 3604.00
structural_cancel_reason: closes the base
expiry_broker: 2026-12-23 11:00:00
note: second test of the base
END
```

| Key | Needed | Value |
|---|---|---|
| `symbol` | yes | the account's own name for it: `XAUUSD`, `SPX500` |
| `side` | yes | `LONG` or `SHORT` |
| `entry` | yes | a price, with no more decimals than the symbol has |
| `stop` | yes | a price |
| `target` | no | a price |
| `order_type` | no | `MARKET`, `STOP` or `LIMIT` — checked, not kept: the send dialog works it out from the price |
| `play` | no | the name of one of his plays, exactly; `Main` or nothing is «Main» |
| `play_version` | with two versions of that play | its version, exactly |
| `structural_cancel` | no | the price at which the plan is void before it fills |
| `structural_cancel_reason` | no, only with the price | one line, at most 200 characters |
| `expiry_broker` | no | `YYYY-MM-DD HH:MM:00` on the broker's clock: ahead, and on the broker's today |
| `invalidation_kind` | with the level | `M5_CLOSE_BEYOND` or `TRADES_BEYOND` |
| `invalidation_level` | with the kind | a price |
| `note` | no, repeatable | text for the card |

## Version 2

Every key of version 1, and these:

```
HAMRAH-PLAN 2
login: 12345678
symbol: XAUUSD
side: SHORT
order_type: LIMIT
entry: 3611.00
stop: 3615.40
target: 3606.60
target_2: 3602.20
lots_1: 0.10
lots_2: 0.10
expiry_broker: 2026-12-23 11:00:00
play: BLSH-60
scan: 20261223-095845-XAUUSD
read_written_broker: 2026-12-23 09:58:45
read_tick_broker: 2026-12-23 09:58:44
m1_closed_broker: 2026-12-23 09:57:00
m5_closed_broker: 2026-12-23 09:50:00
chat_clock: 2026-12-23T11:29:10+03:30
END
```

| Key | Needed | Value |
|---|---|---|
| `target_2` | no, only with `target` | the second half's target, beyond the first |
| `lots` | no, with one target | lots with two decimals, on the symbol's volume step: `0.10` |
| `lots_1` | with `lots_2` and `target_2` | the first half's lots |
| `lots_2` | with `lots_1` and `target_2` | the second half's lots |
| `login` | in a file; in a paste, no | MetaTrader's login: the account the plan is for |
| `scan` | no | the id of the scan it came from: 1–80 of `0-9 A-Z a-z . _ : -` |
| `read_written_broker` | no | `written_at_broker` of the market snapshot the plan was made from: `YYYY-MM-DD HH:MM:SS` |
| `read_tick_broker` | no | the snapshot's last tick, the same shape |
| `m1_closed_broker` | no | its last closed M1 bar |
| `m5_closed_broker` | no | its last closed M5 bar |
| `chat_clock` | no | the chat's own clock with its offset: `2026-12-23T11:29:10+03:30` |

**The lots only lower.** The journal sizes the plan itself; the smaller of the two is used. Two halves above the journal's size are
lowered together, in their proportion.

**The age** is the journal's broker clock when it first reads the block, less `read_written_broker`. Above five minutes the form
warns. Nothing is refused for its age. `chat_clock` is kept and is never used for the age.
