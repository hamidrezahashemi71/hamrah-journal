/**
 * The scratch calculator's own words — `FARSI_COPY_REVIEW.md` §7. Its boxes and hints are the risk form's, read
 * from that locale; only what the calculator says and a card does not is here. Byte-identical to before 12b-3:
 * `calculator.spec.ts` and `bidi.spec.ts` find the dialog by its title and the box by its label.
 */
const en = {
  title: 'Position size',
  note: 'Nothing here is saved. Closing clears it.',
  accountSize: 'Account size',
  ofAccount: 'Of the account',
  accountSizeError: 'Enter the account size as an amount above zero, e.g. 10000.00.',
  /** PLAN-1 (`FARSI_COPY_REVIEW.md` §56): the one thing here that leads to a save — and the save is the plan form's. */
  toPlan: 'Create #plan from this calculation',
  toPlanNeeds: 'Enter the symbol, entry, stop and size first.',
  planSaved: 'Plan saved. You can compute another scenario.',
}

export default en
