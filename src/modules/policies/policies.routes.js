const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { paginate } = require('../../utils/helpers');
const service = require('./policies.service');

const router = Router();

const isoDate = z.iso.date({ message: 'Use the YYYY-MM-DD format' });
const PRODUCTS = ['health', 'vehicle', 'property', 'life', 'travel'];

const createSchema = z
  .object({
    holderId: z.coerce.number().int().positive(),
    product: z.enum(PRODUCTS),
    sumInsured: z.coerce.number().int().positive(),
    premium: z.coerce.number().int().positive(),
    startDate: isoDate,
    endDate: isoDate,
  })
  .refine((v) => v.endDate > v.startDate, {
    message: 'endDate must be after startDate',
    path: ['endDate'],
  })
  .refine((v) => v.premium < v.sumInsured, {
    message: 'premium must be lower than sumInsured',
    path: ['premium'],
  });

const listSchema = z.object({
  status: z.enum(['active', 'lapsed', 'cancelled']).optional(),
  product: z.enum(PRODUCTS).optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

const statusSchema = z.object({
  status: z.enum(['active', 'lapsed', 'cancelled']),
});

const idParam = z.object({ id: z.coerce.number().int().positive() });

router.use('/policies', authenticate);

router.get('/policies', validate(listSchema, 'query'), (req, res) => {
  const q = req.validatedQuery;
  res.json(service.list(q, paginate(q), req.user));
});

router.post('/policies', authorize('agent', 'admin'), validate(createSchema), (req, res) => {
  res.status(201).json({ data: service.create(req.body, req.user) });
});

router.get('/policies/:id', validate(idParam, 'params'), (req, res) => {
  res.json({ data: service.getForUser(req.params.id, req.user) });
});

router.patch(
  '/policies/:id/status',
  authorize('admin'),
  validate(idParam, 'params'),
  validate(statusSchema),
  (req, res) => {
    res.json({ data: service.updateStatus(req.params.id, req.body.status) });
  },
);

module.exports = router;
