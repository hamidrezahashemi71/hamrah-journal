import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **No query shows him a card he deleted — unless it says why** (14e, D-218).
 *
 * The soft delete kept every deleted row, so every query against `cards` has to choose whether it sees them, and the
 * right answer differs (`card-visibility.ts` has the table). Two deliberate exceptions is exactly where the next bug
 * lives: a new query copied from `listAllCards` shows deleted cards on a page, and one copied from a day's list
 * drops them from a backup. So this guard walks the server's source for **every SQL string that names the table**
 * and requires, for each mention of `cards`, one `visible(...)` interpolated into that same string — or the
 * top-level declaration it sits in on `UNFILTERED`, with the reason.
 *
 * The TypeScript AST rather than a grep, for D-062's reason: the doc comments here are full of `FROM cards`, and a
 * guard that flags prose teaches people to reword prose. Walking string and template nodes also sees the SQL where it
 * really is — built in a template, with its predicate as one of the spans.
 *
 * ## What this cannot see
 *
 * - **Which alias a predicate filters.** `OPEN_PLANS_SQL` names the table twice and carries two predicates; this
 *   counts them, and `soft-delete.integration.test.ts` proves each is on the right side of the join.
 * - **A predicate held in a constant** (`${LIVE}`). Only a direct `visible(...)` call counts, on purpose: the call is
 *   what shows, at the query, which state it chose.
 * - **SQL assembled across several literals** where no single one names the table. None exists; the repositories
 *   write each statement in one piece, which is what makes this check possible.
 */

/** The table named as a thing to read or write. `\b` keeps `card_images` out — `_` is a word character. */
const TABLE_MENTION = /\b(?:FROM|JOIN|UPDATE|INTO)\s+cards\b/gi

/**
 * The declarations whose queries see deleted cards on purpose, and why. **Every entry is a decision**, recorded in
 * D-218 — if this grows, ask first whether the new query really should see what he deleted.
 */
const UNFILTERED: Readonly<Record<string, string>> = {
  'server/repository/cards.ts#createCard': 'an INSERT: it reads no row',
  'server/repository/plan-inbox.ts#offererOf': 'a plan made from a block and put in the bin was still made from it: the block is not offered again (D-1270)',
  'server/repository/signal-actions.ts#planSentFacts': 'a plan made from a shadow signal and put in the bin keeps its link and reads «plan made» (D-1052, D-1074): whether it was sent is a fact of the plan wherever it lies',
  'server/repository/mechanical-refusals.ts#refuseOwnerOnTwinCard': 'the account of a card in any state: a restore from the bin of a mechanical card is refused too (SIM-4)',
  'server/db/post-steps.ts#fillAnalysisSymbolsFromAnswers': '0054’s backfill gives a deleted #analysis its answer’s symbol too, so its restore from the bin has it (D-871)',
  'server/repository/cards.ts#updateCard': 'reached only after the filtered getCard, so a deleted card is a 404 first',
  'server/repository/cards.ts#listAllCards': 'the backup export: without deleted cards a restore would destroy them',
  'server/repository/cards.ts#getMaxSortIndex': 'a restored card keeps its index, so a card written since must count it',
  'server/repository/deleted-cards.ts#getCardInAnyState': "restoreCard's answer, and a restore's check of a link to a deleted plan",
  'server/repository/account-child-counts.ts#countAccountChildren': 'deleting the account destroys deleted cards too; the true count includes them',
  'server/repository/accounts.ts#countJournal': 'a restore replaces deleted cards too, and the backup side of the dialog counts them',
  'server/repository/accounts.ts#deleteAccount': "a deleted card's image files go with its account",
  // SET-1 (0029): "is this in use?" counts what the foreign key counts — a deleted card is restored whole, so it still names both.
  'server/repository/setups.ts#IN_USE': 'a deleted card still names its setup: the version it names must not be edited, and the count says so',
  // FIELD-1C (0035): the message of a ring that already happened on a live note; filed in the bin since, its retry still goes.
  'server/repository/reminders.ts#subjectOfRing': 'a ring happened while the note was live; its retry is not taken back by the bin',
  'server/repository/ai-sources.ts#IN_USE': 'a deleted card still names its AI source: the table refuses the delete, and the count agrees with it',
  // LIVE-1 (0057): the predicate itself reads the bin — a #live is live only while its trade is not in it.
  'server/repository/card-visibility.ts#visible': "the predicate's own subquery: a #live's trade in the bin hides the #live with it",
  'server/repository/deleted-cards.ts#liveImagePaths': "a trade's #live cards in every state: the CASCADE destroys them all, so all their files go",
  // ORDER-END-1 part 2 (D-1138): PLAN_CLOSED is written exactly when the plan went to the bin; the order ended is his still.
  'server/repository/order-ends.ts#listFreshOrderEnds': 'an order that ended unfilled is told with its plan’s ref whatever became of the plan — PLAN_CLOSED is the bin itself',
  'server/repository/rb-check.ts#readRbFacts': 'reads a journal before 0014 (D-329): 0007’s soft delete as that schema had it — visible() names 0057’s column',
  'server/repository/card-attachments.ts#attachmentChain': 'a loop is a loop in every state: the chain upward reads cards in the bin too (LIVE-1)',
  'server/repository/card-attachments.ts#putBackNesting': "a restore's second pass: every card it put back, in whatever state the file holds it",
  'server/repository/deleted-cards.ts#countLiveMoments': "the #live cards a trade's destruction takes, in every state — the dialog's true count (rule 6)",
  // NOTE-1B (0067, D-975): a reference id is unique in the journal, so one in the bin is still taken and still gets its own.
  'server/db/post-steps.ts#fillCardRefs': '0067’s backfill gives every card its ref, deleted ones too — one restored from the bin keeps its id',
  'server/repository/card-ref.ts#refTaken': 'a ref held by a card in the bin is taken: unique per journal, and the card comes back with it',
  // DAY-PIN-1 (0087, D-1117): a place is the index's to hold, and a #live whose trade is in the bin is on no page and still holds its own.
  'server/repository/card-tack.ts#heldTacks': 'the places as `idx_cards_day_tack` holds them: a holder no page shows, missed here, would be renumbered into a raw UNIQUE error',
  'server/repository/card-tack.ts#setTackPlace': 'by the index’s own predicate: a hidden holder is renumbered and let go like any other; a card in the bin is not reached',
  // SETUP-BULK-1 (0092, D-1186): which account a batch is on is a fact of its cards wherever they lie — a backup holds them all, and refuses two.
  'server/repository/card-revisions.ts#assertBatch': 'the accounts of a batch’s cards, in any state: a backup carries the bin’s cards too, and refuses a batch on two accounts',
  'server/repository/play-bulk-read.ts#readBulkBook': 'a card in the bin comes back whole: one with a play of its own keeps its group from being moved, so the groups are read in every state (D-1189)',
  'server/repository/play-bulk-read.ts#readPasted': 'a code he pasted is answered wherever its card lies — «in the bin» is said, never «no such card»',
  'server/repository/play-bulk-card.ts#writePlay': 'the code of a card a batch could not write, for the refusal that names it — in the bin by then, as likely as not',
  'server/repository/play-bulk-undo.ts#lastBatchId': 'the last bulk change is the one holding the greatest row id, its cards in the bin or not: read live, an older one would be offered',
  'server/repository/play-bulk-undo.ts#lastBatch': 'a moved card in the bin refuses the undo by name; left out, the undo would split its pair',
  'server/repository/setup-history.ts#playHistories': 'a plan in the bin still says what its play was when its trade closed (D-1187): the live cards and the live exits are read apart, filtered',
  // FEED-MOVE-1 (0091, D-1181): what a move may not carry, and where it may not land, is asked of every card — the bin gives its cards back where they were.
  'server/repository/card-feed-place.ts#kindsUnder': 'a trade in the bin, or filed on another day, still hangs under the card: moving it would carry the record once it comes back',
  'server/repository/card-feed-place.ts#feedCardsOfDay': 'a position held by a card in the bin is taken: restored, the two would stand on one place',
  // DESK-NOTIFY-1 (D-1098): the trade side carries `visible('live', 't')`; the plan side is read in every state.
  'server/repository/plan-fills.ts#listFreshPlanTrades': 'a plan’s fill is his position whatever became of its plan: a binned plan still names the trade it filled',
}

interface CardsQuery {
  /** `file#topLevelDeclaration`, the key `UNFILTERED` uses. */
  site: string
  mentions: number
  predicates: number
  code: string
}

/** The text of a string or template, with each interpolation reduced to `${}`. */
function literalText(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isTemplateExpression(node)) {
    return node.head.text + node.templateSpans.map((span) => '${}' + span.literal.text).join('')
  }
  return null
}

/** How many spans of a template are a direct `visible(...)` call. */
function predicatesIn(node: ts.Node): number {
  if (!ts.isTemplateExpression(node)) return 0
  return node.templateSpans.filter(
    ({ expression }) =>
      ts.isCallExpression(expression) && ts.isIdentifier(expression.expression) && expression.expression.text === 'visible',
  ).length
}

/**
 * The name of the top-level statement a node sits in — the exported function or constant a reader would look for.
 * The outermost rather than the nearest, so a query inside `db.transaction(...)` is named for its function.
 */
function topLevelName(node: ts.Node): string {
  let current = node
  while (!ts.isSourceFile(current.parent)) current = current.parent
  if (ts.isFunctionDeclaration(current) && current.name !== undefined) return current.name.text
  if (ts.isVariableStatement(current)) {
    const [declaration] = current.declarationList.declarations
    if (declaration !== undefined && ts.isIdentifier(declaration.name)) return declaration.name.text
  }
  return '<top level>'
}

export function cardsQueriesIn(path: string, text: string): CardsQuery[] {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const found: CardsQuery[] = []

  const visit = (node: ts.Node): void => {
    const sql = literalText(node)
    const mentions = sql === null ? 0 : [...sql.matchAll(TABLE_MENTION)].length
    if (mentions > 0) {
      found.push({
        site: `${path}#${topLevelName(node)}`,
        mentions,
        predicates: predicatesIn(node),
        code: node.getText(source).replaceAll(/\s+/g, ' ').slice(0, 140),
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

const isFiltered = (query: CardsQuery): boolean => query.predicates === query.mentions

const isTestFile = (path: string): boolean => path.endsWith('.test.ts') || path.startsWith('server/test-support/')

function serverQueries(): CardsQuery[] {
  return sourceFilesUnder('server')
    .filter((path) => !isTestFile(path))
    .flatMap((path) => cardsQueriesIn(path, readFileSync(join(ROOT, path), 'utf8')))
}

describe('every query against cards chooses whether it sees deleted cards', () => {
  const queries = serverQueries()

  it('finds the queries at all — an empty walk would pass everything', () => {
    expect(queries.length).toBeGreaterThanOrEqual(15)
  })

  it('filters with visible(...) per mention of the table, or is on the allow-list with a reason', () => {
    const unexplained = queries
      .filter((query) => !isFiltered(query) && !Object.hasOwn(UNFILTERED, query.site))
      .map((query) => `${query.site} — ${String(query.mentions)} mention(s), ${String(query.predicates)} visible(...): ${query.code}`)
    expect(unexplained, 'add visible(...) to the query, or add the site to UNFILTERED with its reason').toEqual([])
  })

  it('has no allow-list entry that no longer names an unfiltered query', () => {
    const unfilteredSites = new Set(queries.filter((query) => !isFiltered(query)).map((query) => query.site))
    expect(Object.keys(UNFILTERED).filter((site) => !unfilteredSites.has(site))).toEqual([])
  })

  /** §2's table, written out: the sites that must hide deleted cards (or read only them), found filtered. */
  it.each([
    'server/repository/cards.ts#getCard',
    'server/repository/cards.ts#listCardsByDay',
    'server/repository/cards.ts#listCardsByMonth',
    'server/repository/cards.ts#countCardsByDayInMonth',
    'server/repository/cards.ts#listBalanceAffectingCards',
    'server/repository/open-plans.ts#OPEN_PLANS_SQL',
    'server/repository/deleted-cards.ts#deleteCard',
    'server/repository/day-deletion.ts#deleteDayCards',
    'server/repository/day-deletion.ts#countDayDeletion',
    'server/repository/deleted-cards.ts#restoreCard',
    'server/repository/deleted-cards.ts#listDeletedCardsByDay',
  ])('%s carries its predicate', (site) => {
    const atSite = queries.filter((query) => query.site === site)
    expect(atSite.length, `${site} still queries cards`).toBeGreaterThan(0)
    expect(atSite.every(isFiltered), atSite.map((query) => query.code).join('\n')).toBe(true)
  })
})

describe('the guard itself', () => {
  const one = (code: string): CardsQuery[] => cardsQueriesIn('server/x.ts', code)

  it('flags a plain string that reads the table', () => {
    expect(one("export function f() { return db.prepare('SELECT id FROM cards WHERE id = ?') }")).toEqual([
      expect.objectContaining({ site: 'server/x.ts#f', mentions: 1, predicates: 0 }),
    ])
  })

  it('counts a visible(...) span as the predicate', () => {
    const [query] = one('export const Q = `SELECT id FROM cards WHERE ${visible("live")}`')
    expect(query && isFiltered(query)).toBe(true)
  })

  it('wants one predicate per mention — a self-join with one is not filtered', () => {
    const [query] = one('const Q = `SELECT a.id FROM cards AS a LEFT JOIN cards AS b ON b.x = a.id WHERE ${visible("live", "a")}`')
    expect(query).toEqual(expect.objectContaining({ mentions: 2, predicates: 1 }))
    expect(query && isFiltered(query)).toBe(false)
  })

  it('does not count a predicate held in a constant', () => {
    const [query] = one('const LIVE = "deleted_at IS NULL"\nconst Q = `SELECT id FROM cards WHERE ${LIVE}`')
    expect(query?.predicates).toBe(0)
  })

  it('reads no comments, and no other table', () => {
    expect(one('// SELECT id FROM cards\n/** DELETE FROM cards */\nconst Q = "SELECT id FROM card_images"')).toEqual([])
  })

  it('names a query inside a transaction for its outer function', () => {
    const code = 'export function del(db) { const run = db.transaction(() => db.prepare("UPDATE cards SET x = 1")) }'
    expect(one(code)[0]?.site).toBe('server/x.ts#del')
  })
})
