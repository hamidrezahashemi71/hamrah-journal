import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { INDICATOR_SOURCES, indicatorViolations, type IndicatorRule } from './indicator-guard.ts'
import { callsOf } from './recorder-guard.ts'
import { ROOT } from './source-files.ts'

/**
 * **«Hamrah Prep» reads, draws, alerts and writes its one file — and nothing else** (PREP-1, spec §1, D-944). Each rule
 * seen to fire and seen not to fire on its near-miss (the recorder's and executor's pattern, D-236), then the scan over
 * the real indicator, with a floor so green never means "scanned nothing". No test here can run MQL5 (D-314).
 *
 * Red-proof, against this file alone: a `SendNotification(text);` planted in `indicator/HamrahPrep.mq5` — "the real
 * indicator, its include, its self-test and its fixture" failed on P2. PLAN-LINES-1 (D-962): an `OrderSend(request,
 * result);` planted in `indicator/HamrahPlanLines.mqh` failed the real-sources case on P1 — the fifth source is scanned.
 * CHART-1 (D-1130): a `FileDelete(name, FILE_COMMON);` planted in `indicator/HamrahChartFiles.mqh` failed it on P3 — the
 * sixth source is scanned, and its floor below holds the reading of the journal's files and the status it writes; a
 * Farsi comment planted in it failed the ASCII line. Commit 7: an `OrderSend(request, result);` planted in
 * `indicator/HamrahChartDraw.mqh` failed it on P1 — the seventh source, the drawing moved out of the indicator, is scanned.
 */
const FILE = 'indicator/HamrahPrep.mq5'
const rulesIn = (source: string): IndicatorRule[] => [...new Set(indicatorViolations(FILE, source).map((violation) => violation.rule))].sort()

describe('P1 — a trade name, or a library this scan cannot read', () => {
  it.each([
    ['an order sent', 'OrderSend(request, result);'],
    ['the trade class', 'CTrade trade;'],
    ['a request held', 'MqlTradeRequest request;'],
    ['a trade action', 'int a = TRADE_ACTION_DEAL;'],
    ['a market buy named in a comment', '// never Buy here'],
    ['the standard library', '#include <Expert\\Expert.mqh>'],
    ['the trade library', '#include <Trade\\Trade.mqh>'],
  ])('fires on %s', (_label, source) => {
    expect(rulesIn(source)).toContain('P1')
  })

  it.each([
    ['its own include', '#include <HamrahJournal\\HamrahPrep.mqh>'],
    ['the journal files’ include (CHART-1)', '#include <HamrahJournal\\HamrahChartFiles.mqh>'],
    ['the self-test’s fixture', '#include <HamrahJournal\\PrepFixtures.mqh>'],
    ['a name that merely starts with Buy', 'long BuyLevel = 0;'],
    ['an alert', 'Alert("HP: price near PDH");'],
  ])('does not fire on %s', (_label, source) => {
    expect(rulesIn(source)).toEqual([])
  })
})

describe('P2, P3 — a way out, or a file written any other way', () => {
  it.each([
    ['the network', 'WebRequest("GET", url, "", 5000, data, result, headers);', 'P2'],
    ['a push', 'SendNotification(text);', 'P2'],
    ['a DLL', '#import "user32.dll"', 'P2'],
    ['a file removed', 'FileDelete(name, FILE_COMMON);', 'P3'],
    ['a file moved', 'FileMove(a, FILE_COMMON, b, FILE_COMMON);', 'P3'],
  ])('fires on %s', (_label, source, rule) => {
    expect(rulesIn(source)).toContain(rule)
  })
})

describe('P4, P5 — its one folder', () => {
  it.each([
    ['the root of the Common folder', 'int h = FileOpen("prep.csv", FILE_WRITE | FILE_BIN | FILE_COMMON | FILE_SHARE_READ);'],
    ['the terminal’s own folder', 'int h = FileOpen(PREP_DIR + name, FILE_WRITE | FILE_BIN | FILE_SHARE_READ);'],
    ['a write that locks the journal out', 'int h = FileOpen(PREP_DIR + name, FILE_WRITE | FILE_BIN | FILE_COMMON);'],
    ['another folder named as its own', 'const string PREP_DIR = "HamrahJournal\\\\exec\\\\";'],
    ['a macro hiding FileOpen', '#define OPEN FileOpen'],
  ])('P4 fires on %s', (_label, source) => {
    expect(rulesIn(source)).toContain('P4')
  })

  it.each([
    ['a path outside HamrahJournal', 'string p = "Other\\\\prep\\\\x.csv";'],
    ['a path climbing out', 'string p = "HamrahJournal\\\\..\\\\x.csv";'],
  ])('P5 fires on %s', (_label, source) => {
    expect(rulesIn(source)).toContain('P5')
  })

  it.each([
    ['its own write', 'int h = FileOpen(PREP_DIR + name, FILE_WRITE | FILE_BIN | FILE_COMMON | FILE_SHARE_READ | FILE_SHARE_WRITE);'],
    ['the self-test’s write', 'int h = FileOpen(SELFTEST_DIR + "selftest-result.txt", FILE_WRITE | FILE_BIN | FILE_COMMON | FILE_SHARE_READ);'],
    ['its folder', 'const string PREP_DIR = "HamrahJournal\\\\prep\\\\";'],
    ['its folder made', 'FolderCreate("HamrahJournal\\\\prep", FILE_COMMON);'],
    ['a line end in a string', 'text += "\\r\\n";'],
  ])('does not fire on %s', (_label, source) => {
    expect(rulesIn(source)).toEqual([])
  })
})

describe('the real indicator, its include, its self-test and its fixture', () => {
  it('are exactly the seven sources, none compiled beside them, and none breaks a rule', () => {
    const walk = (directory: string): string[] => readdirSync(join(ROOT, directory)).flatMap((name) => {
      const path = `${directory}/${name}`
      return statSync(join(ROOT, path)).isDirectory() ? (name === 'selftest-output' ? [] : walk(path)) : [path]
    })
    expect(existsSync(join(ROOT, 'indicator'))).toBe(true)
    const files = walk('indicator')
    expect(files.filter((path) => /\.(mq5|mqh|ex5)$/.test(path)).sort()).toEqual([...INDICATOR_SOURCES].sort())
    const violations = INDICATOR_SOURCES.flatMap((path) => indicatorViolations(path, readFileSync(join(ROOT, path), 'utf8')))
    expect(violations).toEqual([])
    // Every source is plain ASCII (CHART-1): Farsi in MQL5 source is D-937's encoding risk — his words travel in the files.
    for (const path of INDICATOR_SOURCES) expect(/[^\t\n\r\x20-\x7e]/.test(readFileSync(join(ROOT, path), 'utf8')), path).toBe(false)
    // A floor: the scan read the code that writes the file and sounds the alert, not an empty folder.
    const indicator = readFileSync(join(ROOT, FILE), 'utf8')
    expect(indicator).toMatch(/FileOpen\(PREP_DIR \+ name/)
    expect(indicator).toMatch(/Alert\(/)
    // …and the timer that reads the journal's files to draw its lines — every second since 1.03 (CHART-1; PLAN-LINES-1 read
    // every five, D-962), its reader moved to the drawing include — scanned above too.
    expect(indicator).toMatch(/EventSetTimer\(1\)/)
    expect(readFileSync(join(ROOT, 'indicator/HamrahChartDraw.mqh'), 'utf8')).toMatch(/FileOpen\(PREP_DIR \+ name, FILE_READ/)
    expect(readFileSync(join(ROOT, 'indicator/HamrahPlanLines.mqh'), 'utf8')).toMatch(/PlanParse\(/)
    // …and 1.03's pure half (CHART-1): his levels, the settings, the status it writes, today's high and low — scanned above too.
    const chartFiles = readFileSync(join(ROOT, 'indicator/HamrahChartFiles.mqh'), 'utf8')
    for (const name of ['LevelsParse(', 'SettingsParse(', 'StatusText(', 'DayHlFold(', 'LevelGone(']) expect(chartFiles).toContain(name)
  })
})

/**
 * **1.03 deletes only its own objects** (CHART-1, D-1131; scope-warden's never-cut: deletion only under `<prefix>LVL_` and
 * `PLAN_`, the prefix fence). An empty `ObjPrefix` made `ObjectsDeleteAll(0, ObjPrefix)` delete every object on his chart,
 * his own drawings too: both places that call it at the attach and the removal refuse a prefix under two characters first
 * — `OnDeinit` runs even after `OnInit` refused. Every sweep is under its own name; every other deletion names its own object.
 * Red-proofs, against this file alone: the fence taken out of `OnInit`, out of `OnDeinit`; a deletion of a free name; the
 * levels' sweep widened to the whole prefix — each red.
 */
describe('1.03 deletes only its own objects', () => {
  const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8')
  const bodyOf = (source: string, head: string): string => source.slice(source.indexOf(head), source.indexOf('\n  }\n', source.indexOf(head)))

  it('fences the prefix before it deletes by it, at the attach and at the removal', () => {
    const indicator = read(FILE)
    for (const head of ['int OnInit()', 'void OnDeinit(const int reason)']) {
      const body = bodyOf(indicator, head)
      expect(body.indexOf('StringLen(ObjPrefix) < 2'), head).toBeGreaterThan(-1)
      expect(body.indexOf('StringLen(ObjPrefix) < 2'), head).toBeLessThan(body.indexOf('ObjectsDeleteAll('))
    }
  })

  it('deletes by the prefix alone, its sweeps under LVL_ and PLAN_, and every other object by its own name', () => {
    const sources = INDICATOR_SOURCES.map(read).join('\n')
    expect(callsOf(sources, 'ObjectsDeleteAll').map((call) => call.args.trim())).toEqual(['0, ObjPrefix', '0, ObjPrefix', '0, ObjPrefix'])
    const deletions = callsOf(sources, 'ObjectDelete').map((call) => call.args.trim())
    expect(deletions.length).toBeGreaterThan(3)
    for (const args of deletions) expect(args).toMatch(/^0, (gone\[i\]|ObjPrefix \+ (kind|"DAY_[HL]"))$/)
    expect(read('indicator/HamrahChartFiles.mqh')).toContain('string own = prefix + "LVL_";')
    expect(read('indicator/HamrahPlanLines.mqh')).toContain('string own = prefix + "PLAN_";')
  })
})
