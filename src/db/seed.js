/**
 * Seeds demo data: one admin, one agent, two customers, a few policies and claims.
 * Safe to run repeatedly — it skips if the admin account already exists.
 *
 *   npm run seed
 */
const { getDb, close } = require('./index');
const auth = require('../modules/auth/auth.service');
const policies = require('../modules/policies/policies.service');
const claims = require('../modules/claims/claims.service');

const DEMO_PASSWORD = 'Password123!';

function seed() {
  const db = getDb();
  if (db.prepare('SELECT id FROM users WHERE email = ?').get('admin@demo.local')) {
    console.log('Seed data already present, nothing to do.');
    return;
  }

  const admin = auth.createUser({ name: 'Admin Demo', email: 'admin@demo.local', password: DEMO_PASSWORD, role: 'admin' });
  const agent = auth.createUser({ name: 'Agent Demo', email: 'agent@demo.local', password: DEMO_PASSWORD, role: 'agent' });
  const budi = auth.createUser({ name: 'Budi Santoso', email: 'budi@demo.local', password: DEMO_PASSWORD });
  const sari = auth.createUser({ name: 'Sari Lestari', email: 'sari@demo.local', password: DEMO_PASSWORD });

  const year = new Date().getFullYear();
  const start = `${year - 1}-01-01`;
  const end = `${year + 1}-12-31`;

  const health = policies.create(
    { holderId: budi.id, product: 'health', sumInsured: 100_000_000, premium: 450_000, startDate: start, endDate: end },
    agent,
  );
  const vehicle = policies.create(
    { holderId: budi.id, product: 'vehicle', sumInsured: 250_000_000, premium: 3_500_000, startDate: start, endDate: end },
    agent,
  );
  const property = policies.create(
    { holderId: sari.id, product: 'property', sumInsured: 800_000_000, premium: 2_400_000, startDate: start, endDate: end },
    agent,
  );

  const c1 = claims.submit(
    { policyId: health.id, incidentDate: `${year - 1}-06-10`, description: 'Rawat inap 3 hari karena demam berdarah', amountClaimed: 12_500_000 },
    budi,
  );
  claims.changeStatus(c1.id, { status: 'under_review', note: 'Dokumen lengkap' }, agent);
  claims.changeStatus(c1.id, { status: 'approved', amountApproved: 12_000_000, note: 'Disetujui sesuai plafon kamar' }, agent);
  claims.changeStatus(c1.id, { status: 'paid', note: 'Transfer ke rekening nasabah' }, admin);

  const c2 = claims.submit(
    { policyId: vehicle.id, incidentDate: `${year - 1}-09-02`, description: 'Bemper depan rusak akibat tabrakan ringan', amountClaimed: 4_000_000 },
    budi,
  );
  claims.changeStatus(c2.id, { status: 'under_review' }, agent);

  claims.submit(
    { policyId: property.id, incidentDate: `${year - 1}-11-20`, description: 'Atap bocor dan plafon rusak karena hujan badai', amountClaimed: 15_000_000 },
    sari,
  );

  console.log('Seed complete. Demo accounts (password: %s):', DEMO_PASSWORD);
  for (const u of [admin, agent, budi, sari]) console.log(`  ${u.role.padEnd(8)} ${u.email}`);
}

seed();
close();
