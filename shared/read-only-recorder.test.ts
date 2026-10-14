import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { recorderViolations, type RecorderRule } from './recorder-guard.ts'
import { ROOT } from './source-files.ts'

/**
 * **The recorder EA can never trade** — its guard, built before the EA existed (day 23A, guard first),
 * and proven red against a fixture that sends an order before the tree scan below was trusted.
 *
 * The EA is the one piece of this project that runs *inside* MetaTrader, where a trade function is one
 * line away. The connector's guard cannot read MQL5, so this scan is the recorder's own (`recorder-guard.ts`).
 */

const RECORDER = 'recorder'
const SOME_FILE = 'recorder/HamrahRecorder.mq5'

/** The only file types the folder may hold: the source the scan reads, and its instructions. */
const ALLOWED_EXTENSIONS = ['.mq5', '.mqh', '.md']

const rulesIn = (source: string): RecorderRule[] =>
  [...new Set(recorderViolations(SOME_FILE, source).map((violation) => violation.rule))].sort()

describe('each rule fires, and not on its near-misses', () => {
  it.each([
    ['an order sent', 'bool ok = OrderSend(request, result);'],
    ['an order sent without waiting', 'OrderSendAsync(request, result);'],
    ['a trade pre-check', 'MqlTradeCheckResult check = {};'],
    ['the trade class', 'CTrade trade;'],
    ['the trade library', '#include <Trade\\Trade.mqh>'],
    ['a position closed', 'trade.PositionClose(ticket);'],
    ['a stop moved', 'trade.PositionModify(ticket, sl, tp);'],
    ['an order deleted', 'trade.OrderDelete(ticket);'],
    ['a trade action', 'request.action = TRADE_ACTION_SLTP;'],
  ])('M1 flags %s', (_label, source) => {
    expect(rulesIn(source)).toContain('M1')
  })

  it.each([
    ['a DLL', '#import "user32.dll"'],
    ['the network', 'WebRequest("GET", url, "", 5000, data, result, headers);'],
    ['mail, which the ruling on the phone push did not open', 'SendMail("alert", "stop not set");'],
    ['a file sent away', 'SendFTP("events.csv");'],
  ])('M2 flags %s', (_label, source) => {
    expect(rulesIn(source)).toContain('M2')
  })

  /**
   * **The phone push is allowed, and only it** (owner's ruling, 2026-10-10, D-393). Until then this line was a red
   * fixture under M2. The alert, its sound and the push are how the EA warns; none of them can act on the account.
   */
  it('passes a phone push, the terminal’s alert and its sound', () => {
    expect(rulesIn('bool pushed = SendNotification(text);\nAlert(text);\nPlaySound("alert.wav");')).toEqual([])
  })

  it('M3 flags a file removed', () => {
    expect(rulesIn('FileDelete("HamrahJournal\\\\x.csv", FILE_COMMON);')).toContain('M3')
  })

  it.each([
    ['outside the Common folder', 'int h = FileOpen(RECORDER_DIR + leaf, FILE_READ|FILE_TXT);'],
    ['a write that locks the reader out', 'int h = FileOpen(RECORDER_DIR + leaf, FILE_WRITE|FILE_READ|FILE_SHARE_WRITE|FILE_TXT|FILE_COMMON);'],
  ])('M4 flags a FileOpen %s', (_label, source) => {
    expect(rulesIn(source)).toEqual(['M4'])
  })

  it('M5 flags a path outside the recorder folder', () => {
    expect(rulesIn('string name = "Other\\\\events.csv";')).toEqual(['M5'])
  })

  /**
   * **M6 — a failed write is kept** (owner's requirement, 2026-10-08, D-320). On the first re-attach of his
   * restart check the day file was open in Notepad, `FileOpen` failed with 5004 and the EA printed that the
   * event was not kept, twice: both lines were gone, and came back only because the backfill ran again.
   */
  it.each([
    ['a write that fails while another program holds the file', 'int h = FileOpen(RECORDER_DIR + leaf, FILE_WRITE|FILE_SHARE_READ|FILE_TXT|FILE_COMMON);'],
    ['an event thrown away on a failed write', 'Print("could not open the file; this event is not recorded.");'],
  ])('M6 flags %s', (_label, source) => {
    expect(rulesIn(source)).toEqual(['M6'])
  })

  /**
   * **The bypasses `data-integrity-reviewer` found on 23A-1**, each a way to trade or to write outside
   * `HamrahJournal\` that the first cut of this scan let through. Added here red before the rules changed.
   */
  it.each([
    ['a library that trades without naming a trade function', '#include <Expert\\Expert.mqh>', 'M1'],
    ['a template that attaches another EA', 'ChartApplyTemplate(0, "x.tpl");', 'M2'],
    ['a file written without FileOpen', 'FileSave("x.bin", data, FILE_COMMON);', 'M3'],
    ['a screenshot, which writes a file', 'ChartScreenShot(0, "x.png", 800, 600);', 'M3'],
    ['a database, which writes a file', 'DatabaseOpen("x.db", DATABASE_OPEN_CREATE);', 'M3'],
    ['a write to the root of Common\\Files', 'int h = FileOpen("x.csv", FILE_WRITE|FILE_SHARE_READ|FILE_COMMON);', 'M4'],
    ['a FileOpen through a macro', '#define OPEN FileOpen', 'M4'],
    ['a forward-slash path', 'string n = "Other/x.csv";', 'M5'],
    ['a path climbing out', 'string n = "HamrahJournal\\\\..\\\\x.csv";', 'M5'],
    ['the folder redefined', 'const string RECORDER_DIR = "Other";', 'M5'],
  ])('flags %s', (_label, source, rule) => {
    expect(rulesIn(source)).toContain(rule)
  })

  /**
   * **A chart picture, and only into `HamrahJournal\shots\`** (owner's ruling, 2026-10-14, 5L-C, D-546). The two names
   * left M3 pinned to one folder: a picture is written into the terminal's own `shots\` (the only place MQL5 writes one),
   * and moved from there into the same place in Common. Every other use of either is still M3 — the fixture above
   * (`ChartScreenShot(0, "x.png", 800, 600)`) among them.
   */
  it('passes a chart picture into shots\\, and its move into the Common folder', () => {
    const source = [
      'ChartScreenShot(chart, "HamrahJournal\\\\shots\\\\" + name + ".png", SHOT_WIDTH, SHOT_HEIGHT, ALIGN_RIGHT);',
      'bool moved = FileMove("HamrahJournal\\\\shots\\\\" + leaf, 0, "HamrahJournal\\\\shots\\\\" + leaf, FILE_COMMON | FILE_REWRITE);',
    ].join('\n')
    expect(rulesIn(source)).toEqual([])
  })

  it.each([
    ['a picture in the recorder folder but outside shots', 'ChartScreenShot(chart, RECORDER_DIR + name, 1280, 720);'],
    ['a picture with its name from a variable', 'ChartScreenShot(chart, path, 1280, 720);'],
    ['a move out of the Common folder (its common_flag set)', 'FileMove("HamrahJournal\\\\shots\\\\" + leaf, FILE_COMMON, "HamrahJournal\\\\shots\\\\" + leaf, FILE_COMMON);'],
    ['a move that stays local', 'FileMove("HamrahJournal\\\\shots\\\\" + leaf, 0, "HamrahJournal\\\\shots\\\\" + leaf, FILE_REWRITE);'],
    ['a move of an event file', 'FileMove(RECORDER_DIR + leaf, 0, "HamrahJournal\\\\shots\\\\" + leaf, FILE_COMMON);'],
    ['a move out of shots', 'FileMove("HamrahJournal\\\\shots\\\\" + leaf, 0, RECORDER_DIR + leaf, FILE_COMMON);'],
    ['a move with a fifth argument', 'FileMove("HamrahJournal\\\\shots\\\\" + a, 0, "HamrahJournal\\\\shots\\\\" + a, FILE_COMMON, x);'],
    ['a picture taken through a macro', '#define SHOOT ChartScreenShot'],
    ['a move through a macro', '#define MOVE FileMove'],
    // data-integrity-reviewer, 5L-C: a pin that only checked the start of the expression let these through.
    ['a move whose destination is chosen by a ternary', 'FileMove("HamrahJournal\\\\shots\\\\" + n, 0, "HamrahJournal\\\\shots\\\\" == "" ? RECORDER_DIR + "events.csv" : n, FILE_COMMON|FILE_REWRITE);'],
    ['a picture whose name is chosen by a ternary', 'ChartScreenShot(chart, "HamrahJournal\\\\shots\\\\" != "" ? other : other, 1, 2);'],
    ['a picture whose name ends in a call', 'ChartScreenShot(chart, "HamrahJournal\\\\shots\\\\" + Path(n), 1, 2);'],
    ['a move whose FILE_COMMON is only a comment', 'FileMove("HamrahJournal\\\\shots\\\\" + a, 0, "HamrahJournal\\\\shots\\\\" + a, FILE_REWRITE /* FILE_COMMON */);'],
    ['a move with a flag beyond the two', 'FileMove("HamrahJournal\\\\shots\\\\" + a, 0, "HamrahJournal\\\\shots\\\\" + a, FILE_COMMON | FILE_TXT);'],
  ])('M3 flags %s', (_label, source) => {
    expect(rulesIn(source)).toContain('M3')
  })

  it('still flags a path climbing out of shots, under M5', () => {
    expect(rulesIn('ChartScreenShot(chart, "HamrahJournal\\\\shots\\\\..\\\\x.png", 1280, 720);')).toContain('M5')
  })

  it('passes what the recorder actually does', () => {
    const source = [
      'const string RECORDER_DIR = "HamrahJournal\\\\";',
      'int h = FileOpen(RECORDER_DIR + leaf,',
      '                 FILE_READ|FILE_WRITE|FILE_SHARE_READ|FILE_SHARE_WRITE|FILE_TXT|FILE_ANSI|FILE_COMMON);',
      'HistoryDealGetDouble(deal, DEAL_SL);',
      'void OnTradeTransaction(const MqlTradeTransaction &trans, const MqlTradeRequest &request,',
      '                        const MqlTradeResult &result) {}',
      'if(trans.type == TRADE_TRANSACTION_POSITION) {}',
      'datetime now = TimeTradeServer();',
      'string side = "BUY";',
    ].join('\n')
    expect(rulesIn(source)).toEqual([])
  })
})

describe('the recorder in this repository is read-only', () => {
  it('has a recorder folder to scan', () => {
    expect(existsSync(join(ROOT, RECORDER)), `${RECORDER}/ is missing — the guard would scan nothing`).toBe(true)
  })

  const files = existsSync(join(ROOT, RECORDER)) ? readdirSync(join(ROOT, RECORDER)) : []

  it('holds only files the scan can read, and no compiled EA', () => {
    const unreadable = files.filter((name) => !ALLOWED_EXTENSIONS.some((extension) => name.endsWith(extension)))
    expect(unreadable, 'an .ex5 or anything else is code this scan cannot read').toEqual([])
  })

  it('holds exactly one EA — the floor, so green never means "scanned nothing"', () => {
    expect(files.filter((name) => name.endsWith('.mq5'))).toEqual(['HamrahRecorder.mq5'])
  })

  /**
   * **M6's other half, about the whole file rather than a line**: what a failed write keeps is retried on a
   * timer, so a live event survives a locked file as a backfilled one does. No test here can run MQL5
   * (D-314) — `recorder/README.md`'s check R is the behaviour's proof, on his terminal.
   */
  it('retries what a failed write kept, on a timer (M6)', () => {
    const source = readFileSync(join(ROOT, SOME_FILE), 'utf8')
    expect(source, 'an OnTimer handler').toMatch(/void\s+OnTimer\s*\(\s*\)/)
    expect(source, 'a timer set when the EA starts').toMatch(/EventSetTimer\s*\(/)
  })

  it('has no violation in any source file', () => {
    const violations = files
      .filter((name) => name.endsWith('.mq5') || name.endsWith('.mqh'))
      .flatMap((name) => recorderViolations(`${RECORDER}/${name}`, readFileSync(join(ROOT, RECORDER, name), 'utf8')))
    expect(violations).toEqual([])
  })
})
