# Phase 4 — the shell: one column, two themes, an app you click

**Status:** APPROVED · **Owner:** Hamidreza Hashemi · **Written:** 2026-09-15
**Follows:** phase 3 (Farsi, RTL, Radix) · **Assets:** `brand/`

---

## 0. What was asked, in his words

> *حرفه‌ای‌تر، تجاری‌تر و نزدیک به اپلیکیشن native … اپ smooth‌تر شه … در عین حال کارآمدی فعلی رو کاملا حفظ کنه.*
> *600 پیکسل عرض هم کافیه … همه چی جمع و جورتره و چشم کمتر دو دو میکنه.*

Plus: use the logo and favicon, a PWA so it opens with one click, theme and language toggles he can
actually find, and better loading animation.

## 1. The rule that governs the phase, again

> **Every existing behavioural test passes unmodified.**

965 unit · 264 integration · 142 e2e. This phase changes how the app **looks and launches**, not what
it does. A test that must change is a behaviour change: say why in the decision log. *"کارآمدی فعلی
رو کاملا حفظ کنه"* is that rule in his words.

---

# Part A — the 600px column, and why it is the biggest item

## 2. The problem he named is real and has a name

Card rows currently span the whole window — around 1900px on his screen. Two costs:

1. **Line length.** Text is comfortable at roughly 45–75 characters. A Farsi note across 1900px is far
   past that, and at the end of every line the eye has to travel the whole width back. That is
   exactly *«چشم دو دو میکنه»*.
2. **Scattered figures.** On a `#plan` row, `SIZE 0.09`, `ENTRY 4400.00`, `STOP 4390.00`,
   `TARGET 4420.00`, `R:R 2.00`, `RISK 90.00 USD · 0.90%` sit strung across the width as one line.
   The two numbers that matter — risk and R:R — are the hardest to find.

## 3. The ruling

**A centred content column, `max-inline-size: 600px`, balance rail included.** The window may be any
width; the column does not grow.

**The position row becomes a compact block, not a line.** Instead of six label-value pairs across
1900px, a small grid that wraps inside 600px — with **risk and R:R given visual weight above the
rest**, because they are what he is checking.

This is the one item where the design must be opinionated rather than tidy. Give it
`design:design-critique` on the real screens before deciding the grid.

**Do not reduce information.** Every figure on screen today is still on screen. This is about where
the eye lands first, not about hiding things.

---

# Part B — two themes, and the toggles he cannot find

## 4. Light theme

`design/tokens.css` currently defines one palette. Add a light set.

- **`tokens.test.ts` must cover both themes.** Its contrast assertions are day 10's punch-list work;
  a light theme that fails them is not shipped. Extend the test before writing the palette.
- Default follows `prefers-color-scheme`, with an explicit choice overriding it — the same shape as
  the language preference, and stored the same way.

He will probably keep dark, beside dark charts. Build it anyway; he asked, and the token system
either supports a second theme or it was never a token system.

## 5. Both toggles belong in the toolbar

The language switch exists (12b-2, `accounts.language`) but lives inside the Accounts page — which is
why *«هنوز نمیبینم»*. That is the right report about the wrong thing: the feature works, the
placement is wrong.

**Theme and language are one pair of app preferences and sit together in the toolbar**, beside
`Position size` and `Accounts`. Compact — two small controls, not two labelled rows.

---

# Part C — the PWA, and the part of it that is not the PWA

## 6. Name the real problem first

> *تا با یک کلیک اجرا شه و نخواد هر دفعه از ترمینال اپ رو ران کنم*

**A PWA does not solve this on its own.** The app needs the Hono server running — it holds the
database and the media files. Installing the client as a PWA gives a window and an icon; it does not
start a server. Two problems, two fixes:

### 6.1 The server must already be running — and it must be the built one

- `pnpm build`, and the server serves the built client. **Verify that `server/main.ts` serves static
  files in production; if it does not, that is the first piece of work.**
- A Windows shortcut that runs the built server, placed in `shell:startup` so it is up at logon.
- Ship it as a small documented script in the repo, not as instructions in a chat message.

**Side benefit worth stating in the decision log:** daily use stops running `node --watch`, which is
what made *saving a `.sql` file migrate the real journal* (11b). The hazard remains for development
and disappears for use.

### 6.2 Then the PWA makes it feel like an app

- **Web app manifest** — `display: "standalone"`, `theme_color` and `background_color` from the
  tokens, `lang`, `dir`, and the icons in `brand/`:
  `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (already generated), `favicon.svg`.
- **A no-op service worker.** Chrome wants one for installability; this app must **not cache**.
  It is served from localhost with no network latency to hide, so a cache buys nothing and risks the
  worst outcome — him looking at a stale build of his own journal after an update. Register a
  pass-through worker and write that reasoning next to it, or the next person will "improve" it into
  a cache.
- `favicon.svg` wired into `index.html` — the small-size variant, per `brand/preview.png`.

---

# Part D — "native" and "smooth", made specific

## 7. What actually produces that feeling

Not one big thing. Nine small ones, all cheap:

| | |
|---|---|
| **No text selection on chrome** | buttons, labels, tabs, the toolbar. **Card prose stays selectable** — D-136 was deliberate and must not be undone here |
| **`:focus-visible`, not `:focus`** | focus rings for the keyboard, not on every mouse click |
| **No tap highlight** | `-webkit-tap-highlight-color: transparent` |
| **`overscroll-behavior: none`** | the page stops bouncing at its ends |
| **Instant press feedback** | a real `:active` state on every control |
| **Scrollbars styled to the theme** | the default light scrollbar on a dark app is the single most "web page" detail there is |
| **Motion from tokens** | two or three durations and one easing curve in `tokens.css`, used everywhere. Ad-hoc timings are why interfaces feel loose |
| **Short transitions** | 120–200 ms. Longer reads as sluggish, not smooth |
| **`prefers-reduced-motion`** | honoured, with the tokens set to zero |

## 8. Loading

Replace text and spinners with **skeletons shaped like the content that is coming** — a day list
skeleton with card-shaped blocks, a balance skeleton the width of a balance. A spinner says *"wait"*;
a skeleton says *"here is what is arriving"*, and it removes the layout jump when content lands,
which is most of what "smooth" means.

Keep every existing loading **state** — `common.loading`, `delete.counting`, `cards.form.saving`,
`images.strip.adding`. Their words stay where a word is right; their presentation changes.

---

# Part E — phase 3's remaining three

Small, and they belong in the first session since they touch the same surfaces:

- **Radix Select** for Symbol and Direction (phase 3 §12, deferred from 12c). The 11d ruling holds:
  an unset Direction shows nothing selected.
- **Jalali as a secondary label** — display only, structure stays Gregorian (phase 3 §10–§11), and
  the R2 rule: **Gregorian is written in Latin, Jalali in Persian** — `15 Sep · 24 شهریور`.
- **The `←`/`→` glyphs and the viewer's arrow keys** still assume LTR. Follow visual direction.

---

## 9. Scope and the split

Roughly 26 hours. `scope-warden` rules; the seam that follows from the above:

1. **The column** — the 600px recompose, the position block, Radix Select, the arrows and the Jalali
   label. The layout decisions land first because everything else styles what they produce.
2. **Themes and chrome** — the light palette with `tokens.test.ts` extended first, the toolbar with
   both toggles, the native-feel list in §7.
3. **Motion and launch** — the motion tokens, the skeletons, then the build, the manifest, the
   service worker, the startup script.

**Never cut:** extending `tokens.test.ts` before the light palette, and the no-cache reasoning beside
the service worker. Both are the cheap-now, expensive-later kind.

## 10. Out

- **No Tailwind, no shadcn.** Phase 3 §0 stands.
- **No true Jalali calendar.** Phase 3 §11.
- **No offline caching.** §6.2.
- **No MetaTrader, no statistics across cards, no `cards` rebuild.** Triggers unchanged.
- **No feature may be removed to make the column fit.** §3.
