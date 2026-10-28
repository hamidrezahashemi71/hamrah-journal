# Day 12b — the strings, and making the Farsi screen readable

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**, phase 3. `7e9310c` is committed: 908 unit · 264 integration ·
70 e2e, **with no existing test file changed**. The owner ran the 12a browser pass and every item
passed — the layout mirrors correctly on every screen.

The app is currently unusable in Farsi, for the reason you identified: the layout is mirrored but the
text is English, and mixed runs read out of order. The owner has set his language to `en` in the
meantime. **Today is what makes Farsi real.**

---

## Read

1. **`PHASE3_LOCALIZATION_AND_UI_SPEC.md`** — §2, §3, §4, §8, §9 are today. §3 and §4 have **moved
   from 12c to today** for the reason in "What changed" below.
2. `CLAUDE.md`, `ARCHITECTURE.md` (through D-147, both banners, §7 and its two rules)
3. `client/features/cards/risk/texts.ts` and the warning copy from 11e — the hardest strings to
   translate well, and the ones the owner will judge.

The phase rule is unchanged and it held perfectly in 12a:

> **Every existing behavioural test passes unmodified.** If one has to change, that is a behaviour
> change: say why in the decision log.

---

## What changed since the spec was written, and why

**1. §3 and §4 move from 12c to today.** You reported that a risk reads `USD · 1.00% 100.00`.
Translating the interface does not fix that — it is a numeric run, not a sentence. It needs bidi
isolation. Spec §2 says a misread risk figure beside MetaTrader is the thing this whole rule exists
to prevent, so it does not wait a session.

**2. A new first item, from your Select finding.** You wrote:

> *With Symbol and Direction as buttons, the e2e form reader would silently stop reading those two
> fields rather than fail.*

That is the right call and the wrong situation. The display-vs-record reader is this app's most
valuable guard, and a component swap could have **blinded it without turning anything red** — the
fifth instance of "the suite passed while testing the wrong thing."

**So: make the reader fail loudly on a field it cannot read.** A field it does not recognise is an
error, not a skip. Prove it the §7 way: point it at an element shape it does not handle, watch it go
red for that reason, revert. This is the prerequisite that makes 12c's Select swap safe.

Do this **first**, before any string moves.

---

## What today is

### 1. The form reader fails loudly (above)

### 2. Strings into locale files — spec §8

All user-visible text into `fa` and `en` files. Two guards, both of which must go red before they go
green:

- **Key parity** — identical key sets in both locales. A missing translation fails the build; it
  never falls back to a key name on screen.
- **No literal user text in components** — a lint rule against string literals in JSX text positions
  and in `aria-label`, `placeholder`, `title`. It will not be perfect. It has to make adding an
  English-only string annoying enough to notice.

Without both, the translation rots within three features. That is the same argument as the
logical-property guard, which found 5 real violations in 30 stylesheets on its first run.

### 3. Numeric inputs stay LTR — spec §3

`dir="ltr"` on entry, stop, target, volume, risk %, risk amount, balance, account size and clock
time. Without it the caret, the selection and a leading `-` go wrong in an RTL document, on exactly
the fields he types into most.

### 4. Bidi isolation — spec §4

Every embedded Latin or numeric run inside Farsi text, and every composed figure, gets `<bdi>` or
`unicode-bidi: isolate`. The known broken ones from your report:

```
USD10,125.50          → should read  10,125.50 USD
USD · 1.00% 100.00    → should read  100.00 USD · 1.00%
Sep 13:32 15          → should read  15 Sep 13:32
+125.50 shown as 125.50+
```

**Hashtags stay Latin and isolated.** `#plan`, `#trade`, `#analysis`, `#result`, `#note` are the
card kinds' canonical names — they are in the registry, in the data, and in the owner's original
Telegram workflow. Translating them would create two names for one thing. Wrap them so they render
as `#plan`, not `plan#`. A Farsi label may sit beside the tag; the tag itself does not change.

**Test with a real sentence of his**: Farsi words, a symbol, and a price in one line.

### 5. The Farsi — spec §9

**Write it, do not translate it.** The 11e warning strings were shaped as English by `ux-copy`; their
Farsi must read as Farsi, not as English word order in Persian letters.

Use the owner's own vocabulary. From his own writing in this project:

| | |
|---|---|
| plan / trade / analysis / result / note | پلن · معامله · تحلیل · نتیجه · یادداشت |
| volume, lot | حجم، لات |
| risk | ریسک |
| balance | موجودی |
| account | حساب |
| card | کارت |
| warning | هشدار |
| entry / stop / target | قیمت ورود · حد ضرر · حد سود |
| screenshot | اسکرین‌شات |
| backup | پشتیبان |

Where a term is not on this list and the repo's Farsi documents use one, prefer theirs over a
dictionary word.

**Deliver every Farsi string as one flat list he can read in a single pass** — key, English, Farsi —
not scattered through the diff. He writes Farsi natively and this is the one part of the phase where
his review is worth more than any skill. Then stop and wait for his corrections before committing
the copy.

### 6. The direction-blind test

Your one Farsi failure — a tab spec pressing `→` for "next day", which is correctly the *previous*
day in RTL — is a test encoding an LTR assumption. Make it **direction-aware**, deriving the expected
key from the current direction. Do not just swap the arrow: that trades one hard-coded direction for
another, and the next reader will not know which one is intentional.

### 7. The default language

Farsi is the default but the Farsi screen is not finished until today ends. **Before you commit
anything that changes strings, make sure the default cannot leave him on a broken screen** — either
today's work completes the Farsi picture, or the default falls back to English with a one-line
decision explaining when it flips. Say which you did.

---

## What today is NOT

- **No Radix Select.** 12c, after item 1 makes it safe.
- **No Jalali.** 12c. Structure stays Gregorian — spec §11.
- **No design or token changes.** `tokens.css` and `tokens.test.ts` untouched. 12c.
- **No new features.** If this phase changes what the app does, something has gone wrong.

---

## The sequence

1. Read the spec §2–§4, §8, §9.
2. Plan in plan mode, hours per item. This is larger than 12a: ~60 files hold strings. Check the
   arithmetic and be honest if it splits.
3. Run **`scope-warden`**. Binding. Tell it item 1 and the guards land today whatever else is cut,
   and that the Farsi copy has an owner-review checkpoint in the middle.
4. Show the plan and wait.
5. Build: form reader → guards → extraction → numeric direction → bidi → Farsi copy.
6. **Stop at the Farsi list and wait for his corrections.**
7. `pnpm verify` and `pnpm test:smoke` green, **with no existing test file modified**. Run the whole
   suite in **both** directions and report both numbers.
8. Append decisions. Commit.
9. Hand him a browser list — in Farsi this time, including the four broken figures above, and one
   card containing a real mixed Farsi-and-numbers sentence.

## Done means

He can read the whole app in Farsi, every figure reads in the right order, `#plan` reads as `#plan`,
typing `4400.00` behaves normally, and a missing translation fails the build rather than showing a
key name.

---

## On premises

Verified: your 12a report and the owner's browser pass. Not verified: how many files actually hold
user-visible strings, and the current shape of the e2e form reader. If anything here does not match
the repo, the repo is right — say so rather than working around it.

Start by reading.
