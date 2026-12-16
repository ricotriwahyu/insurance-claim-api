const jwt = require('jsonwebtoken');
const config = require('../config');
const AppError = require('../utils/AppError');
const { getDb } = require('../db');

/** Verifies the Bearer token and attaches the current user to req.user. */
function authenticate(req, _res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(AppError.unauthorized());
  }

  let payload;
  try {
    payload = jwt.verify(token, config.jwt.secret);
  } catch {
    return next(AppError.unauthorized('Invalid or expired token'));
  }

  const user = getDb()
    .prepare('SELECT id, name, email, role FROM users WHERE id = ?')
    .get(payload.sub);
  if (!user) return next(AppError.unauthorized('User no longer exists'));

  req.user = user;
  return next();
}

/** Allows the request only for the given roles. */
function authorize(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.user.role)) return next(AppError.forbidden());
    return next();
  };
}

module.exports = { authenticate, authorize };
