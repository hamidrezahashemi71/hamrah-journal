import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/**
 * «تغییر گروهی پلی» (SETUP-BULK-1, D-1190) — `FARSI_COPY_REVIEW.md` §172. Every count and code is isolated left to right; an
 * account's and a play's name arrive as nodes, in their own direction. «An order of this plan is in MetaTrader, or may be» is
 * §154 row 11's, reused from «تکثیر».
 */
const n = (count: number): ReactNode => ltr(String(count))
const many = (count: number, noun: string): ReactNode => sentence(n(count), ` ${noun}${count === 1 ? '' : 's'}`)

const words = {
  open: 'Change play in bulk…',
  title: 'Change the play of many cards',
  account: (name: ReactNode) => sentence('Account: ', name),
  refs: 'Card codes',
  refsNote: (count: number) => sentence('Anything that is not a card code is ignored — ', many(count, 'code'), ' read.'),
  ignored: (list: ReactNode) => sentence('Not a card code, ignored: ', list),
  target: 'Move to play',
  pickTarget: 'Choose the play to move them to',
  preview: 'Preview',
  summary: {
    codes: (read: number, found: number) => sentence(many(read, 'code'), ' · ', n(found), ' found'),
    moves: (cards: number, play: ReactNode, trades: number, plans: number) => sentence(many(cards, 'card'), cards === 1 ? ' moves to ' : ' move to ', play, ' (', many(trades, 'trade'), ', ', many(plans, 'plan'), ')'),
  },
  afterClose: (count: number) => sentence(many(count, 'closed trade'), ' will read “play named after the close” — counted apart in Statistics.'),
  olderThan: (play: ReactNode, day: string, count: number) => sentence(play, ' was made on ', ltr(day), '; ', many(count, 'card'), count === 1 ? ' is' : ' are', ' older than it.'),
  offList: (name: ReactNode) => sentence(name, ' is not on this account’s plays — each moved trade will read “play off the list”.'),
  head: {
    pulled: (count: number) => sentence('Pulled in (', n(count), ')'),
    unchanged: (count: number) => sentence('Not changed (', n(count), ')'),
    already: (play: ReactNode, count: number) => sentence('Already on ', play, ' (', n(count), ')'),
    changing: (count: number) => sentence('Will change (', n(count), ')'),
  },
  why: {
    plan: (ref: string) => sentence('the plan of ', ltr(ref)),
    trade: (ref: string) => sentence('a trade of ', ltr(ref)),
    leg: (leg: number, ref: string) => sentence('leg ', n(leg), ' of ', ltr(ref), '’s position'),
    legFollows: (leg: number, ref: string) => sentence('leg ', n(leg), ' of ', ltr(ref), '’s position — follows leg ', n(1)),
  },
  reason: {
    NOT_FOUND: 'No card has this code',
    OTHER_ACCOUNT: (name: ReactNode) => sentence('A card of ', name, ' — only this account’s cards change'),
    BINNED: 'In the bin',
    BINNED_MEMBER: (ref: string) => sentence(ltr(ref), ' is in the bin and would come back without this play — restore it or delete it for good first'),
    NO_PLAY: (kind: ReactNode) => sentence(kind, ' carries no play'),
    RETIRED: (play: ReactNode) => sentence(play, ' is retired — choose a play you still trade'),
    OPEN: 'Still open — change it on its card',
    NO_TRADE: 'A plan with no trade — change it on its card',
    CHECKLIST: (play: ReactNode) => sentence('Holds the answers of ', play, '’s checklist — change it on its card'),
    GROUP: (ref: string) => sentence('Moves only with ', ltr(ref), ', which does not change'),
    TWIN: 'The mechanical player’s card',
    TOO_MANY: (max: number) => sentence('At most ', many(max, 'card'), ' in one change'),
    SIM: 'Not in the simulator — its clock can go back',
  },
  confirm: (count: number) => sentence('Change the play of ', many(count, 'card')),
  stale: 'Something changed since the preview — look again.',
  done: (count: number, play: ReactNode) => sentence('The play of ', many(count, 'card'), ' is now ', play),
  saveError: 'The plays were not changed',
  undo: 'Undo',
  last: (when: string, count: number, play: ReactNode) => sentence('Last bulk change: ', ltr(when), ' · ', many(count, 'card'), ' to ', play),
  undone: (count: number) => sentence('The last bulk change was taken back (', many(count, 'card'), ')'),
  undoError: 'The change was not taken back',
  held: {
    CHANGED: (list: ReactNode) => sentence('Cannot be undone — the play of these cards changed since: ', list),
    BINNED: (list: ReactNode) => sentence('Cannot be undone — in the bin: ', list),
    CHECKLIST: (list: ReactNode) => sentence('Cannot be undone — these hold checklist answers now; clear them first: ', list),
  },
  joined: (list: ReactNode) => sentence('These joined the change’s cards afterwards and keep the new play: ', list),
}

export default words
