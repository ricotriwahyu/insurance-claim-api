const crypto = require('node:crypto');

/** Builds a readable unique reference, e.g. CLM-20261216-4F9A2C. */
function generateNumber(prefix) {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const random = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${date}-${random}`;
}

/** Normalises page/limit query params into SQL-friendly values. */
function paginate(query) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 10));
  return { page, limit, offset: (page - 1) * limit };
}

function pageMeta({ page, limit }, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) || 1 };
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

module.exports = { generateNumber, paginate, pageMeta, today };
