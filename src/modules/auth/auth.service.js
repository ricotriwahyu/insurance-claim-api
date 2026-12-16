const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../../config');
const { getDb } = require('../../db');
const AppError = require('../../utils/AppError');

const PUBLIC_FIELDS = 'id, name, email, role, created_at';

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
  });
}

function createUser({ name, email, password, role = 'customer' }) {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) throw AppError.conflict('Email is already registered');

  const hash = bcrypt.hashSync(password, 10);
  const { lastInsertRowid } = db
    .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(name, email, hash, role);

  return db.prepare(`SELECT ${PUBLIC_FIELDS} FROM users WHERE id = ?`).get(lastInsertRowid);
}

function register(input) {
  const user = createUser({ ...input, role: 'customer' });
  return { user, token: signToken(user) };
}

function login({ email, password }) {
  const row = getDb().prepare('SELECT * FROM users WHERE email = ?').get(email);
  // Same message for unknown email and wrong password to avoid user enumeration.
  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    throw AppError.unauthorized('Invalid email or password');
  }
  const { password_hash: _hash, ...user } = row;
  return { user, token: signToken(user) };
}

function listUsers(role) {
  const db = getDb();
  if (role) {
    return db.prepare(`SELECT ${PUBLIC_FIELDS} FROM users WHERE role = ? ORDER BY id`).all(role);
  }
  return db.prepare(`SELECT ${PUBLIC_FIELDS} FROM users ORDER BY id`).all();
}

module.exports = { createUser, register, login, listUsers, signToken };
