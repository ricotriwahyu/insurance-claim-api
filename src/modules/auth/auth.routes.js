const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const service = require('./auth.service');

const router = Router();

const credentials = {
  email: z.email().trim().toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
};

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  ...credentials,
});

const loginSchema = z.object({
  email: credentials.email,
  password: z.string().min(1),
});

const staffSchema = registerSchema.extend({
  role: z.enum(['agent', 'admin']),
});

router.post('/auth/register', validate(registerSchema), (req, res) => {
  res.status(201).json(service.register(req.body));
});

router.post('/auth/login', validate(loginSchema), (req, res) => {
  res.json(service.login(req.body));
});

router.get('/auth/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

// Admin-only: create agent or admin accounts.
router.post('/users', authenticate, authorize('admin'), validate(staffSchema), (req, res) => {
  res.status(201).json({ user: service.createUser(req.body) });
});

router.get('/users', authenticate, authorize('admin', 'agent'), (req, res) => {
  const role = ['customer', 'agent', 'admin'].includes(req.query.role) ? req.query.role : undefined;
  res.json({ data: service.listUsers(role) });
});

module.exports = router;
