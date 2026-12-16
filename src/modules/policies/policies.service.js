const { getDb } = require('../../db');
const AppError = require('../../utils/AppError');
const { generateNumber, pageMeta } = require('../../utils/helpers');

const isStaff = (user) => user.role === 'agent' || user.role === 'admin';

function findById(id) {
  return getDb().prepare('SELECT * FROM policies WHERE id = ?').get(id);
}

/** Loads a policy and checks the user is allowed to see it. */
function getForUser(id, user) {
  const policy = findById(id);
  if (!policy) throw AppError.notFound('Policy not found');
  if (!isStaff(user) && policy.holder_id !== user.id) {
    // 404 instead of 403 so customers can't probe other people's policies.
    throw AppError.notFound('Policy not found');
  }
  return policy;
}

function create(input, user) {
  const db = getDb();
  const holder = db.prepare('SELECT id, role FROM users WHERE id = ?').get(input.holderId);
  if (!holder || holder.role !== 'customer') {
    throw AppError.unprocessable('holderId must reference an existing customer');
  }

  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO policies
        (policy_number, holder_id, product, sum_insured, premium, start_date, end_date, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      generateNumber('POL'),
      input.holderId,
      input.product,
      input.sumInsured,
      input.premium,
      input.startDate,
      input.endDate,
      user.id,
    );
  return findById(lastInsertRowid);
}

function list(filters, pagination, user) {
  const where = [];
  const params = [];

  if (!isStaff(user)) {
    where.push('holder_id = ?');
    params.push(user.id);
  }
  if (filters.status) {
    where.push('status = ?');
    params.push(filters.status);
  }
  if (filters.product) {
    where.push('product = ?');
    params.push(filters.product);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const db = getDb();
  const { total } = db.prepare(`SELECT COUNT(*) AS total FROM policies ${clause}`).get(...params);
  const data = db
    .prepare(`SELECT * FROM policies ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...params, pagination.limit, pagination.offset);

  return { data, meta: pageMeta(pagination, total) };
}

function updateStatus(id, status) {
  const policy = findById(id);
  if (!policy) throw AppError.notFound('Policy not found');
  if (policy.status === 'cancelled') {
    throw AppError.unprocessable('A cancelled policy cannot be changed');
  }
  getDb().prepare('UPDATE policies SET status = ? WHERE id = ?').run(status, id);
  return findById(id);
}

module.exports = { findById, getForUser, create, list, updateStatus, isStaff };
