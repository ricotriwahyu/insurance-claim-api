const { getDb, transaction } = require('../../db');
const AppError = require('../../utils/AppError');
const { generateNumber, pageMeta, today } = require('../../utils/helpers');
const policies = require('../policies/policies.service');
const { checkTransition, allowedNext } = require('./claimWorkflow');

function findById(id) {
  return getDb().prepare('SELECT * FROM claims WHERE id = ?').get(id);
}

function canSee(claim, user) {
  return policies.isStaff(user) || claim.claimant_id === user.id;
}

function getForUser(id, user) {
  const claim = findById(id);
  if (!claim || !canSee(claim, user)) throw AppError.notFound('Claim not found');
  return claim;
}

/** Full claim view: policy summary, documents, status history, next actions. */
function getDetail(id, user) {
  const claim = getForUser(id, user);
  const db = getDb();
  return {
    ...claim,
    policy: db
      .prepare('SELECT id, policy_number, product, sum_insured, status FROM policies WHERE id = ?')
      .get(claim.policy_id),
    documents: db
      .prepare(
        'SELECT id, original_name, mimetype, size, uploaded_at FROM claim_documents WHERE claim_id = ? ORDER BY id',
      )
      .all(claim.id),
    history: db
      .prepare(
        `SELECT h.from_status, h.to_status, h.note, h.changed_at, u.name AS changed_by
           FROM claim_status_history h JOIN users u ON u.id = h.changed_by
          WHERE h.claim_id = ? ORDER BY h.id`,
      )
      .all(claim.id),
    nextStatuses: allowedNext(claim.status),
  };
}

function submit(input, user) {
  const policy = policies.getForUser(input.policyId, user);

  if (policy.status !== 'active') {
    throw AppError.unprocessable('Claims can only be filed on an active policy');
  }
  if (input.incidentDate > today()) {
    throw AppError.unprocessable('incidentDate cannot be in the future');
  }
  if (input.incidentDate < policy.start_date || input.incidentDate > policy.end_date) {
    throw AppError.unprocessable('incidentDate is outside the policy coverage period');
  }
  if (input.amountClaimed > policy.sum_insured) {
    throw AppError.unprocessable('amountClaimed exceeds the policy sum insured');
  }

  // Staff can file on behalf of the policy holder; the claimant is always the holder.
  const claimantId = policy.holder_id;

  return transaction((db) => {
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO claims (claim_number, policy_id, claimant_id, incident_date, description, amount_claimed)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        generateNumber('CLM'),
        policy.id,
        claimantId,
        input.incidentDate,
        input.description,
        input.amountClaimed,
      );
    db.prepare(
      'INSERT INTO claim_status_history (claim_id, from_status, to_status, note, changed_by) VALUES (?, NULL, ?, ?, ?)',
    ).run(lastInsertRowid, 'submitted', 'Claim submitted', user.id);
    return findById(lastInsertRowid);
  });
}

function list(filters, pagination, user) {
  const where = [];
  const params = [];

  if (!policies.isStaff(user)) {
    where.push('c.claimant_id = ?');
    params.push(user.id);
  }
  if (filters.status) {
    where.push('c.status = ?');
    params.push(filters.status);
  }
  if (filters.policyId) {
    where.push('c.policy_id = ?');
    params.push(filters.policyId);
  }
  if (filters.from) {
    where.push('c.incident_date >= ?');
    params.push(filters.from);
  }
  if (filters.to) {
    where.push('c.incident_date <= ?');
    params.push(filters.to);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const db = getDb();
  const { total } = db.prepare(`SELECT COUNT(*) AS total FROM claims c ${clause}`).get(...params);
  const data = db
    .prepare(
      `SELECT c.*, p.policy_number, p.product
         FROM claims c JOIN policies p ON p.id = c.policy_id
         ${clause}
        ORDER BY c.id DESC LIMIT ? OFFSET ?`,
    )
    .all(...params, pagination.limit, pagination.offset);

  return { data, meta: pageMeta(pagination, total) };
}

function changeStatus(id, { status, note, amountApproved }, user) {
  const claim = getForUser(id, user);

  const reason = checkTransition(claim.status, status, user.role);
  if (reason) throw AppError.unprocessable(reason);

  let approved = claim.amount_approved;
  if (status === 'approved') {
    if (amountApproved === undefined) {
      throw AppError.badRequest('amountApproved is required when approving a claim');
    }
    if (amountApproved > claim.amount_claimed) {
      throw AppError.unprocessable('amountApproved cannot exceed amountClaimed');
    }
    approved = amountApproved;
  }
  if (status === 'rejected' && !note) {
    throw AppError.badRequest('A note explaining the rejection is required');
  }

  return transaction((db) => {
    db.prepare(
      "UPDATE claims SET status = ?, amount_approved = ?, updated_at = datetime('now') WHERE id = ?",
    ).run(status, approved ?? null, claim.id);
    db.prepare(
      'INSERT INTO claim_status_history (claim_id, from_status, to_status, note, changed_by) VALUES (?, ?, ?, ?, ?)',
    ).run(claim.id, claim.status, status, note ?? null, user.id);
    return findById(claim.id);
  });
}

function addDocuments(id, files, user) {
  const claim = getForUser(id, user);
  if (!['submitted', 'under_review'].includes(claim.status)) {
    throw AppError.unprocessable('Documents can only be added while the claim is open');
  }
  if (!files || files.length === 0) {
    throw AppError.badRequest('Attach at least one file in the "documents" field');
  }

  return transaction((db) => {
    const insert = db.prepare(
      `INSERT INTO claim_documents (claim_id, filename, original_name, mimetype, size, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const f of files) {
      insert.run(claim.id, f.filename, f.originalname, f.mimetype, f.size, user.id);
    }
    return db
      .prepare(
        'SELECT id, original_name, mimetype, size, uploaded_at FROM claim_documents WHERE claim_id = ? ORDER BY id',
      )
      .all(claim.id);
  });
}

module.exports = { findById, getForUser, getDetail, submit, list, changeStatus, addDocuments };
