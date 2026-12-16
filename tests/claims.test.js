const { app, request, makeUser, bearer, makePolicy, makeClaim, pastDate } = require('./helpers');

describe('claims', () => {
  let admin;
  let agent;
  let alice;
  let bob;
  let policy;

  beforeAll(async () => {
    admin = makeUser('admin');
    agent = makeUser('agent');
    alice = makeUser('customer');
    bob = makeUser('customer');
    policy = await makePolicy(agent, alice);
  });

  const patchStatus = (user, claim, body) =>
    request(app).patch(`/api/claims/${claim.id}/status`).set(bearer(user)).send(body);

  describe('submission rules', () => {
    test('customer submits a claim on their active policy', async () => {
      const claim = await makeClaim(alice, policy);
      expect(claim.claim_number).toMatch(/^CLM-\d{8}-[0-9A-F]{6}$/);
      expect(claim).toMatchObject({ status: 'submitted', claimant_id: alice.id, amount_approved: null });
    });

    test('cannot claim on someone else\'s policy', async () => {
      const res = await request(app)
        .post('/api/claims')
        .set(bearer(bob))
        .send({ policyId: policy.id, incidentDate: pastDate, description: 'Not my policy at all', amountClaimed: 1000 });
      expect(res.status).toBe(404);
    });

    test('amount cannot exceed the sum insured', async () => {
      const res = await request(app)
        .post('/api/claims')
        .set(bearer(alice))
        .send({ policyId: policy.id, incidentDate: pastDate, description: 'Very large claim amount', amountClaimed: 999_000_000 });
      expect(res.status).toBe(422);
      expect(res.body.error.message).toMatch(/sum insured/);
    });

    test('incident date must be in the past and inside coverage', async () => {
      const future = `${new Date().getFullYear() + 1}-06-01`;
      const res = await request(app)
        .post('/api/claims')
        .set(bearer(alice))
        .send({ policyId: policy.id, incidentDate: future, description: 'Incident in the future', amountClaimed: 1000 });
      expect(res.status).toBe(422);

      const before = await request(app)
        .post('/api/claims')
        .set(bearer(alice))
        .send({ policyId: policy.id, incidentDate: '2000-01-01', description: 'Before coverage started', amountClaimed: 1000 });
      expect(before.status).toBe(422);
      expect(before.body.error.message).toMatch(/coverage period/);
    });

    test('claims are refused on a non-active policy', async () => {
      const lapsed = await makePolicy(agent, alice);
      await request(app)
        .patch(`/api/policies/${lapsed.id}/status`)
        .set(bearer(admin))
        .send({ status: 'lapsed' });

      const res = await request(app)
        .post('/api/claims')
        .set(bearer(alice))
        .send({ policyId: lapsed.id, incidentDate: pastDate, description: 'Claim on lapsed policy', amountClaimed: 1000 });
      expect(res.status).toBe(422);
    });
  });

  describe('workflow', () => {
    test('happy path: submitted -> under_review -> approved -> paid, with history', async () => {
      const claim = await makeClaim(alice, policy, { amountClaimed: 8_000_000 });

      expect((await patchStatus(agent, claim, { status: 'under_review' })).status).toBe(200);

      const approved = await patchStatus(agent, claim, {
        status: 'approved',
        amountApproved: 7_500_000,
        note: 'Room upgrade not covered',
      });
      expect(approved.status).toBe(200);
      expect(approved.body.data.amount_approved).toBe(7_500_000);

      expect((await patchStatus(admin, claim, { status: 'paid' })).status).toBe(200);

      const detail = await request(app).get(`/api/claims/${claim.id}`).set(bearer(alice));
      expect(detail.status).toBe(200);
      expect(detail.body.data.status).toBe('paid');
      expect(detail.body.data.nextStatuses).toEqual([]);
      expect(detail.body.data.history.map((h) => h.to_status)).toEqual([
        'submitted',
        'under_review',
        'approved',
        'paid',
      ]);
    });

    test('cannot skip review', async () => {
      const claim = await makeClaim(alice, policy);
      const res = await patchStatus(admin, claim, { status: 'approved', amountApproved: 1000 });
      expect(res.status).toBe(422);
      expect(res.body.error.message).toMatch(/Allowed: under_review, cancelled/);
    });

    test('customers cannot review their own claims', async () => {
      const claim = await makeClaim(alice, policy);
      const res = await patchStatus(alice, claim, { status: 'under_review' });
      expect(res.status).toBe(422);
    });

    test('approval needs an amount within the claimed amount', async () => {
      const claim = await makeClaim(alice, policy, { amountClaimed: 2_000_000 });
      await patchStatus(agent, claim, { status: 'under_review' });

      expect((await patchStatus(agent, claim, { status: 'approved' })).status).toBe(400);
      expect(
        (await patchStatus(agent, claim, { status: 'approved', amountApproved: 3_000_000 })).status,
      ).toBe(422);
    });

    test('rejection needs a note', async () => {
      const claim = await makeClaim(alice, policy);
      await patchStatus(agent, claim, { status: 'under_review' });

      expect((await patchStatus(agent, claim, { status: 'rejected' })).status).toBe(400);
      const res = await patchStatus(agent, claim, { status: 'rejected', note: 'Pre-existing condition' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('rejected');
    });

    test('customer can cancel their own submitted claim', async () => {
      const claim = await makeClaim(alice, policy);
      const res = await patchStatus(alice, claim, { status: 'cancelled', note: 'Filed by mistake' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('cancelled');
    });
  });

  describe('listing and access', () => {
    test('customers only see their own claims; staff see all', async () => {
      const bobPolicy = await makePolicy(agent, bob);
      await makeClaim(bob, bobPolicy);

      const mine = await request(app).get('/api/claims').set(bearer(bob));
      expect(mine.body.data.length).toBeGreaterThan(0);
      expect(mine.body.data.every((c) => c.claimant_id === bob.id)).toBe(true);

      const all = await request(app).get('/api/claims?limit=100').set(bearer(agent));
      const claimants = new Set(all.body.data.map((c) => c.claimant_id));
      expect(claimants.has(alice.id) && claimants.has(bob.id)).toBe(true);
    });

    test('filters by status', async () => {
      const res = await request(app).get('/api/claims?status=paid').set(bearer(agent));
      expect(res.status).toBe(200);
      expect(res.body.data.every((c) => c.status === 'paid')).toBe(true);
    });

    test('rejects an invalid status filter', async () => {
      const res = await request(app).get('/api/claims?status=unknown').set(bearer(agent));
      expect(res.status).toBe(400);
    });

    test('another customer gets 404 for a claim they do not own', async () => {
      const claim = await makeClaim(alice, policy);
      const res = await request(app).get(`/api/claims/${claim.id}`).set(bearer(bob));
      expect(res.status).toBe(404);
    });
  });

  describe('documents', () => {
    test('uploads a PDF to an open claim', async () => {
      const claim = await makeClaim(alice, policy);
      const res = await request(app)
        .post(`/api/claims/${claim.id}/documents`)
        .set(bearer(alice))
        .attach('documents', Buffer.from('%PDF-1.4 test'), { filename: 'kwitansi.pdf', contentType: 'application/pdf' });

      expect(res.status).toBe(201);
      expect(res.body.data[0]).toMatchObject({ original_name: 'kwitansi.pdf', mimetype: 'application/pdf' });
    });

    test('rejects unsupported file types', async () => {
      const claim = await makeClaim(alice, policy);
      const res = await request(app)
        .post(`/api/claims/${claim.id}/documents`)
        .set(bearer(alice))
        .attach('documents', Buffer.from('MZ'), { filename: 'virus.exe', contentType: 'application/x-msdownload' });
      expect(res.status).toBe(400);
    });
  });

  describe('reports', () => {
    test('summary is available to staff only', async () => {
      expect((await request(app).get('/api/reports/summary').set(bearer(alice))).status).toBe(403);

      const res = await request(app).get('/api/reports/summary').set(bearer(admin));
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        activePolicies: expect.any(Number),
        totalClaims: expect.any(Number),
        totalPaid: expect.any(Number),
      });
      expect(res.body.data.byStatus.length).toBeGreaterThan(0);
    });
  });
});
