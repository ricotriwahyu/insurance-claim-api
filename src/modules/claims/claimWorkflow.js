/**
 * Claim lifecycle as a small state machine.
 *
 *   submitted ──► under_review ──► approved ──► paid
 *       │               │
 *       ▼               ▼
 *   cancelled        rejected
 *
 * Each transition lists the roles allowed to perform it.
 */
const TRANSITIONS = {
  submitted: {
    under_review: ['agent', 'admin'],
    cancelled: ['customer', 'admin'],
  },
  under_review: {
    approved: ['agent', 'admin'],
    rejected: ['agent', 'admin'],
  },
  approved: {
    paid: ['admin'],
  },
  rejected: {},
  paid: {},
  cancelled: {},
};

const STATUSES = Object.keys(TRANSITIONS);

function allowedNext(status) {
  return Object.keys(TRANSITIONS[status] || {});
}

/**
 * Returns null when the transition is allowed, otherwise a reason string.
 */
function checkTransition(from, to, role) {
  const targets = TRANSITIONS[from];
  if (!targets || !(to in targets)) {
    const options = allowedNext(from);
    return options.length
      ? `Cannot move a claim from "${from}" to "${to}". Allowed: ${options.join(', ')}`
      : `Claim is already "${from}" and cannot change any more`;
  }
  if (!targets[to].includes(role)) {
    return `Role "${role}" cannot move a claim from "${from}" to "${to}"`;
  }
  return null;
}

module.exports = { TRANSITIONS, STATUSES, allowedNext, checkTransition };
