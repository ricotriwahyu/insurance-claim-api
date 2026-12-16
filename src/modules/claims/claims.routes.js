const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Router } = require('express');
const multer = require('multer');
const { z } = require('zod');
const config = require('../../config');
const validate = require('../../middleware/validate');
const { authenticate } = require('../../middleware/auth');
const AppError = require('../../utils/AppError');
const { paginate } = require('../../utils/helpers');
const { STATUSES } = require('./claimWorkflow');
const service = require('./claims.service');

const router = Router();

const ALLOWED_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

const upload = multer({
  storage: multer.diskStorage({
    destination(_req, _file, cb) {
      fs.mkdirSync(config.uploadDir, { recursive: true });
      cb(null, config.uploadDir);
    },
    filename(_req, file, cb) {
      // Never trust the client file name on disk.
      const ext = path.extname(file.originalname).toLowerCase().slice(0, 10);
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: config.maxUploadBytes, files: 5 },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_TYPES.has(file.mimetype)) {
      return cb(AppError.badRequest('Only PDF, JPEG and PNG files are allowed'));
    }
    return cb(null, true);
  },
});

const isoDate = z.iso.date({ message: 'Use the YYYY-MM-DD format' });

const submitSchema = z.object({
  policyId: z.coerce.number().int().positive(),
  incidentDate: isoDate,
  description: z.string().trim().min(10).max(2000),
  amountClaimed: z.coerce.number().int().positive(),
});

const listSchema = z.object({
  status: z.enum(STATUSES).optional(),
  policyId: z.coerce.number().int().positive().optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

const statusSchema = z.object({
  status: z.enum(STATUSES),
  note: z.string().trim().min(3).max(1000).optional(),
  amountApproved: z.coerce.number().int().positive().optional(),
});

const idParam = z.object({ id: z.coerce.number().int().positive() });

router.use('/claims', authenticate);

router.get('/claims', validate(listSchema, 'query'), (req, res) => {
  const q = req.validatedQuery;
  res.json(service.list(q, paginate(q), req.user));
});

router.post('/claims', validate(submitSchema), (req, res) => {
  res.status(201).json({ data: service.submit(req.body, req.user) });
});

router.get('/claims/:id', validate(idParam, 'params'), (req, res) => {
  res.json({ data: service.getDetail(req.params.id, req.user) });
});

router.patch(
  '/claims/:id/status',
  validate(idParam, 'params'),
  validate(statusSchema),
  (req, res) => {
    res.json({ data: service.changeStatus(req.params.id, req.body, req.user) });
  },
);

router.post(
  '/claims/:id/documents',
  validate(idParam, 'params'),
  upload.array('documents', 5),
  (req, res) => {
    try {
      const documents = service.addDocuments(req.params.id, req.files, req.user);
      res.status(201).json({ data: documents });
    } catch (err) {
      // Remove files that were stored but not recorded.
      for (const f of req.files || []) fs.rm(f.path, { force: true }, () => {});
      throw err;
    }
  },
);

module.exports = router;
