const { Router } = require('express');
const { authenticate, authorize } = require('../../middleware/auth');
const { getDb } = require('../../db');

const router = Router();

/** Dashboard numbers for agents and admins. */
router.get('/reports/summary', authenticate, authorize('agent', 'admin'), (_req, res) => {
  const db = getDb();

  const byStatus = db
    .prepare(
      `SELECT status, COUNT(*) AS count, COALESCE(SUM(amount_claimed), 0) AS amountClaimed
         FROM claims GROUP BY status ORDER BY status`,
    )
    .all();

  const byProduct = db
    .prepare(
      `SELECT p.product, COUNT(c.id) AS claims, COALESCE(SUM(c.amount_approved), 0) AS amountApproved
         FROM policies p LEFT JOIN claims c ON c.policy_id = p.id
        GROUP BY p.product ORDER BY p.product`,
    )
    .all();

  const totals = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM policies WHERE status = 'active') AS activePolicies,
         (SELECT COUNT(*) FROM claims) AS totalClaims,
         (SELECT COALESCE(SUM(amount_approved), 0) FROM claims WHERE status = 'paid') AS totalPaid`,
    )
    .get();

  const decided = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status IN ('approved', 'paid') THEN 1 ELSE 0 END) AS approved,
         SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected
       FROM claims`,
    )
    .get();
  const decidedCount = (decided.approved || 0) + (decided.rejected || 0);
  const approvalRate = decidedCount ? Math.round(((decided.approved || 0) / decidedCount) * 100) : null;

  res.json({ data: { ...totals, approvalRate, byStatus, byProduct } });
});

module.exports = router;
