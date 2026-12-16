const { checkTransition, allowedNext } = require('../src/modules/claims/claimWorkflow');

describe('claim workflow', () => {
  test.each([
    ['submitted', 'under_review', 'agent'],
    ['submitted', 'cancelled', 'customer'],
    ['under_review', 'approved', 'agent'],
    ['under_review', 'rejected', 'admin'],
    ['approved', 'paid', 'admin'],
  ])('allows %s -> %s for %s', (from, to, role) => {
    expect(checkTransition(from, to, role)).toBeNull();
  });

  test.each([
    ['submitted', 'approved', 'admin', /Allowed: under_review, cancelled/],
    ['under_review', 'approved', 'customer', /Role "customer" cannot/],
    ['approved', 'paid', 'agent', /Role "agent" cannot/],
    ['paid', 'cancelled', 'admin', /cannot change any more/],
  ])('rejects %s -> %s for %s', (from, to, role, message) => {
    expect(checkTransition(from, to, role)).toMatch(message);
  });

  test('final states have no next status', () => {
    expect(allowedNext('paid')).toEqual([]);
    expect(allowedNext('rejected')).toEqual([]);
    expect(allowedNext('cancelled')).toEqual([]);
  });
});
