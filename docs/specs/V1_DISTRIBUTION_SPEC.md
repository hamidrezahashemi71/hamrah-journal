# Version 1.0 — an app someone else can install

> Written 2026-09-17. **Executed after the MetaTrader phase**, not before. It is a phase, not a
> session: roughly 12–20 hours, and most of it is not features.

---

## 1. What is being asked

> *installer داشته باشه و بدون نیاز به ترمینال و کد و احراز هویت و رمزنگاری، صرفا در کامپیوتر لوکال
> خودشون بتونن بالا بیارن و مثل من استفاده کنن*

Two friends, their own Windows machines, their own journals. They double-click an installer, answer
nothing technical, and get the app the owner uses.

**No authentication and no encryption is correct and stays correct** — each person's journal is on
their own machine, in their own user profile, like a Word document. It stops being a non-issue and
becomes a **disclosure**: §8.

---

## 2. The packaging decision — and it is the only architectural one here

The app is a Node server (Hono + better-sqlite3, a **native** module) serving a built Vite client on
localhost, opened as an installed Chrome app, with the server started at logon.

| approach | what it costs |
|---|---|
| **A. Installer + bundled portable Node** — Inno Setup or NSIS wraps a Node runtime, the built app, `node_modules`, and the startup shortcut | **No code restructure at all.** Smallest change, smallest risk, ~60–90 MB. Updates mean running a new installer — fine for two people |
| **B. Electron** | A real window with no Chrome dependency, and a well-trodden auto-update path. But it moves the server into Electron's main process, and `better-sqlite3` must be rebuilt against Electron's ABI. ~150 MB and a week |
| **C. Tauri** | ~10 MB, but the backend is Rust or a Node sidecar, and nobody here writes Rust |
| **D. Node SEA / pkg** | The native module is the problem in both, and neither solves startup or the browser |

> **Take A.** The main risk in this whole phase is breaking an app that works, and A changes no
> application code — it only packages it. It also keeps the friends on **exactly the build the owner
> runs**, so a bug they hit is a bug he can reproduce.

**B is the upgrade path, not the starting point.** Revisit it only if A's update story or the Chrome
dependency turns out to hurt in practice. Record that as the decision, with this reasoning, so it is
not re-litigated every time someone reads the folder size.

## 3. Where their data goes — already solved, do not re-solve

`HAMRAH_DATA_ROOT` exists and `server/db/paths.ts` reads it (13c §3, D-196). **That work was done for
exactly this day.**

- **Program Files is not writable** without elevation, so `<install dir>/data` is wrong.
- The installer sets the data root to the user's own profile — `%LOCALAPPDATA%\Hamrah Journal` or a
  folder under Documents. **Decide which and write down why**; Documents is visible and easy to back
  up by hand, LOCALAPPDATA is conventional and out of the way. For a journal with screenshots the
  owner may want to copy to a USB stick (D-004's whole argument), which points at Documents.
- `/api/health` already reports the resolved root. The app should show it somewhere a person can find
  — they will need it the first time they want to back up or move machines.

## 4. The native module — verify, do not assume

`better-sqlite3` ships a compiled `.node` binary per Node version and platform. The installer must
carry the right one, built against the **bundled** Node, for **Windows x64**.

- **Verify on a machine that has never had Node, pnpm or a build toolchain installed.** A build that
  works because the developer's machine has Visual Studio Build Tools is the classic failure here, and
  it fails silently until someone else runs it.
- If a friend is on Windows arm64, say so rather than shipping something that will not load.
- Pin the Node version in the installer and record it. `package.json` says `"node": ">=22"`; the
  installer needs an exact one.

## 5. First run — the state nobody has ever seen

The app has been used by one person who already had an account, instruments and thresholds. **A fresh
install has none of that**, and that screen has never been looked at.

What a new person meets on first open must be walked through end to end, on a clean data root:

- No accounts → a path to create one, with its name, broker, currency, opening day and starting
  balance. **Not an empty page with a toolbar.**
- The three thresholds: explained in one line each, and **"leave blank for no warning" made obvious** —
  an unset threshold now has a visible state (14f §1), so the empty case reads honestly.
- No instruments, or the wrong ones: §6.
- No screenshots, no cards: the day view's empty state.

**Run it as a real first run, on a scratch root, and write down everything confusing.** This is the
one part of this phase that is genuinely unknown, and it cannot be reasoned about from the outside.

## 6. Instruments — the thing most likely to break on someone else's machine

The app has an instruments table (`shared/schemas/instrument.ts`,
`server/repository/instruments.ts`). **Whether it is seeded with the owner's broker's symbols is not
verified here and must be checked before anything else in this phase.**

Brokers name the same market differently — `XAUUSD`, `XAUUSD.m`, `GOLD`, `XAUUSDm` — and carry
different contract sizes and digit counts. **A position sized against the wrong contract size is a
wrong lot size**, which is the most expensive failure this app could hand someone.

So:

- If instruments are seeded from the owner's broker, a friend needs to add or correct their own, **and
  there must be a way to do that without editing a database.**
- Whatever they set, the risk calculation shows its working — the figures it derives are already on
  screen, so a wrong contract size is visible as a wrong money risk to anyone who checks.
- **State in the app, once, that the instrument's contract size and digits come from what they
  entered, not from their broker.** The app cannot know their broker's specification and must not
  imply it does.

## 7. MetaTrader is NOT in the installer

The connector is Python — the `MetaTrader5` package exists for Python and nothing else. Putting a
Python runtime and that package inside a non-technical installer is a bigger job than everything else
in this document combined.

`PHASE2_MT5_FILL_SPEC.md` §9 already settled the principle: **the connector is optional, always.** So:

> **v1.0 ships the journal. Everything works by hand. MetaTrader is a separate, documented, optional
> step for whoever wants it.**

Say this plainly to the friends before they install, so "use it like me" is not oversold. The owner
will have MetaTrader connected; they may not.

> **Requirement: the app stores no broker credentials** (owner's ruling, 2026-09-17, D-239). No installer step,
> first-run screen or connector setup may ask a friend for their broker password or server name, or store one
> anywhere. The connector attaches to the MetaTrader terminal that is already open and logged in on the same
> machine (`mt5.initialize()` with no arguments), and it never starts a terminal itself. A credential would buy
> nothing, because the terminal already holds the login, and it would make this app something that holds the
> keys to a trading account. This is a distribution requirement, not a convenience of day 16: the installer
> work reads it here.

## 8. The disclosure — short, once, and honest

At install, and again on first run, in Farsi and English:

- The journal lives in a folder on **this** computer. Nothing is sent anywhere.
- **There is no password and nothing is encrypted.** Anyone who can use this Windows account can read
  it, and anyone who can read the folder can read it.
- Backups are in that same folder. **Copying the folder is the backup; losing the drive loses both** —
  the app already states this limit and the installer must not imply more.
- It is a journal and an advisory tool. **It never places orders.**

Four lines. Not a licence agreement nobody reads.

## 9. Version and updates

`package.json` says `0.1.0`. Three people running three builds makes "which version is that bug in?" a
real question for the first time.

- Bump to **1.0.0**, and **show the version in the app** where a person can read it out.
- `/api/health` returns it too, so a support question has one answer.
- An update is: download the new installer, run it, **data untouched.** Prove that — install, create an
  account and a card, install again over it, and the card is still there. **This is the test that
  matters most in this phase**, because the failure it catches destroys someone else's journal.

## 10. Uninstall must not take their journal

The uninstaller removes the program. **It does not touch the data folder**, and it says so on the way
out, naming the path.

An uninstaller that silently deletes a year of someone's trading journal is the worst thing this
project could ship. Assert it.

## 11. When it fails, they must be able to see it

A non-technical person whose server did not start sees a browser error and nothing else.

- The log path is **findable from inside the app** — a line in the settings, or a button that opens
  the folder.
- If the server is not running, the shortcut should say so in words rather than opening a dead page.
- `scripts/README.md`'s troubleshooting already exists; the installed version needs the same content
  somewhere a non-developer will look.

## 12. What v1.0 is NOT

- **Not multi-user.** One person, one machine, one journal — unchanged.
- **Not networked, not cloud, not shared.** No sync, no accounts, no server.
- **Not authenticated or encrypted.** §8 discloses it; it is not a gap being deferred.
- **Not a product.** Two friends and the owner. No pricing, no licence, no telemetry, no crash
  reporting that sends anything anywhere.
- **Not a reason to change the app for them.** Their requests are recorded, not built. The project's
  purpose is the owner's edge and the owner's profitability; a feature that only a friend wants goes
  on a list, with a gate, like everything else.
- **Not auto-updating.** §9.

## 13. Order and cost

**After the MetaTrader phase.** Two reasons: the friends should get an app whose shape has stopped
moving, and §7's answer depends on where the connector lands.

| | ~hours |
|---|---|
| §6 instruments — check first, it may be the largest item | 2–5 |
| §5 first-run walkthrough and whatever it finds | 3–6 |
| §2 + §4 the installer itself, with a clean-machine test | 4–6 |
| §9 version, and the install-over-existing-data proof | 2 |
| §8, §10, §11 disclosure, uninstall, logs | 2 |
| **total** | **13–21** |

**§6 is checked before the phase is planned**, because if instruments are hardcoded to one broker, that
is a feature to build and not a box to tick, and it changes the size of everything.

## 14. Before the first friend installs anything

Two things the owner does, not the agent:

1. **Install it himself on a machine that has never had Node** — a spare laptop, or a fresh Windows
   user account. Every assumption in this document is about that machine.
2. **Then install it for the first friend, watching them use it for an hour.** The hour is the
   deliverable. What they reach for and cannot find is worth more than any list either of us would
   write.

**One friend first.** If that hour goes well, the second costs nothing. If it does not, the second was
going to cost twice.
