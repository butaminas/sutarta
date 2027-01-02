// What this checkout does differently from v0.16.2 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.

const HEADER = 'hold "The header waits for the new design" on src/**, until end of 2027-06-01 (Dev One, today (<today>))', ONLY = 'It runs only if a person approves it here, or runs it in their own terminal.';
const SENT = 'Said here for other repos (each puts it in its own instruction files at its next session):';
export const INTENDED = [
  {
    scenario: 'a rule 0.3.0 split over two spaces', step: 'shop: sutarta end <id> --why The new design is in',
    reason: 'The other part ends with it, so the question shows it too.',
    gone: [`permissionDecisionReason: sutarta: this ends a rule: ${HEADER}, kept in the shared space other. ${ONLY}`],
    new: [`permissionDecisionReason: sutarta: this ends a rule: ${HEADER}, kept in the shared space other; also its other part <kept1>, kept in the shared space team: ${HEADER}. ${ONLY}`],
  },
  {
    scenario: 'one id in two spaces', step: 'shop: sutarta list --all',
    reason: 'The list shows how far a convention for other repos got.',
    new: [`out: ${SENT}`, 'out:   20261201-bbbbbbbb  convention  Ana, 2026-12-01', 'out:     Say member, not user', 'out:     declined: shop'],
  },
  {
    scenario: 'conventions 0.3.0 left pending', step: 'api: sutarta list',
    reason: 'The list shows which repos a convention or decision hasn\'t reached yet.',
    new: [`out: ${SENT}`, 'out:   <kept1>  convention  you, today (<today>)', 'out:     Amounts are integers in cents', 'out:     not there yet: shop, web',
      'out:   <kept2>  decision  you, today (<today>)', 'out:     The admin role is called owner', 'out:     not there yet: shop, web'],
  },
];

// Words of a line that comes up in many steps, changed everywhere: { reason, was, now }.
export const REWORDED = [];
