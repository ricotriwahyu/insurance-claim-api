const { app, request, makeUser, bearer, makePolicy, coverage } = require('./helpers');

describe('policies', () => {
  let admin;
  let agent;
  let alice;
  let bob;

  beforeAll(() => {
    admin = makeUser('admin');
    agent = makeUser('agent');
    alice = makeUser('customer');
    bob = makeUser('customer');
  });

  test('agent issues a policy with a generated policy number', async () => {
    const policy = await makePolicy(agent, alice, { product: 'vehicle' });
    expect(policy.policy_number).toMatch(/^POL-\d{8}-[0-9A-F]{6}$/);
    expect(policy).toMatchObject({ holder_id: alice.id, product: 'vehicle', status: 'active' });
  });

  test('customers cannot issue policies', async () => {
    const res = await request(app)
      .post('/api/policies')
      .set(bearer(alice))
      .send({ holderId: alice.id, product: 'health', sumInsured: 1000000, premium: 1000, ...coverage });
    expect(res.status).toBe(403);
  });

  test('validates dates and amounts', async () => {
    const res = await request(app)
      .post('/api/policies')
      .set(bearer(agent))
      .send({
        holderId: alice.id,
        product: 'health',
        sumInsured: 1_000_000,
        premium: 2_000_000,
        startDate: '2026-12-31',
        endDate: '2026-01-01',
      });
    expect(res.status).toBe(400);
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['endDate', 'premium']));
  });

  test('holder must be an existing customer', async () => {
    const res = await request(app)
      .post('/api/policies')
      .set(bearer(agent))
      .send({ holderId: agent.id, product: 'health', sumInsured: 1_000_000, premium: 1_000, ...coverage });
    expect(res.status).toBe(422);
  });

  test('customers only see their own policies', async () => {
    const bobPolicy = await makePolicy(agent, bob);

    const list = await request(app).get('/api/policies').set(bearer(alice));
    expect(list.status).toBe(200);
    expect(list.body.data.every((p) => p.holder_id === alice.id)).toBe(true);

    const other = await request(app).get(`/api/policies/${bobPolicy.id}`).set(bearer(alice));
    expect(other.status).toBe(404);
  });

  test('supports filters and pagination', async () => {
    await makePolicy(agent, alice, { product: 'travel' });
    const res = await request(app)
      .get('/api/policies?product=travel&limit=1&page=1')
      .set(bearer(agent));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].product).toBe('travel');
    expect(res.body.meta).toMatchObject({ page: 1, limit: 1 });
  });

  test('only admins change policy status, and cancelled is final', async () => {
    const policy = await makePolicy(agent, alice);
    const url = `/api/policies/${policy.id}/status`;

    expect((await request(app).patch(url).set(bearer(agent)).send({ status: 'lapsed' })).status).toBe(403);

    const cancelled = await request(app).patch(url).set(bearer(admin)).send({ status: 'cancelled' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe('cancelled');

    const again = await request(app).patch(url).set(bearer(admin)).send({ status: 'active' });
    expect(again.status).toBe(422);
  });
});
