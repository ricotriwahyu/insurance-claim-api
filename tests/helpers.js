const request = require('supertest');
const app = require('../src/app');
const auth = require('../src/modules/auth/auth.service');

const PASSWORD = 'Password123!';
let counter = 0;

/** Creates a user directly in the DB and returns it with a valid token. */
function makeUser(role = 'customer') {
  counter += 1;
  const user = auth.createUser({
    name: `${role} ${counter}`,
    email: `${role}${counter}@test.local`,
    password: PASSWORD,
    role,
  });
  return { ...user, token: auth.signToken(user) };
}

const bearer = (user) => ({ Authorization: `Bearer ${user.token}` });

const year = new Date().getFullYear();
const coverage = { startDate: `${year - 1}-01-01`, endDate: `${year + 1}-12-31` };
const pastDate = `${year - 1}-06-15`;

async function makePolicy(agent, holder, overrides = {}) {
  const res = await request(app)
    .post('/api/policies')
    .set(bearer(agent))
    .send({
      holderId: holder.id,
      product: 'health',
      sumInsured: 50_000_000,
      premium: 300_000,
      ...coverage,
      ...overrides,
    });
  if (res.status !== 201) throw new Error(`makePolicy failed: ${JSON.stringify(res.body)}`);
  return res.body.data;
}

async function makeClaim(customer, policy, overrides = {}) {
  const res = await request(app)
    .post('/api/claims')
    .set(bearer(customer))
    .send({
      policyId: policy.id,
      incidentDate: pastDate,
      description: 'Hospitalised for two days after an accident',
      amountClaimed: 5_000_000,
      ...overrides,
    });
  if (res.status !== 201) throw new Error(`makeClaim failed: ${JSON.stringify(res.body)}`);
  return res.body.data;
}

module.exports = { app, request, makeUser, bearer, makePolicy, makeClaim, coverage, pastDate, PASSWORD };
