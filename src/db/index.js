const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('../config');

let db;

function open(file = config.dbFile) {
  if (file !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  }
  const conn = new DatabaseSync(file);
  conn.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  return conn;
}

/** Returns the shared connection, opening it on first use. */
function getDb() {
  if (!db) db = open();
  return db;
}

/** Runs fn inside a transaction; rolls back if it throws. */
function transaction(fn) {
  const conn = getDb();
  conn.exec('BEGIN');
  try {
    const result = fn(conn);
    conn.exec('COMMIT');
    return result;
  } catch (err) {
    conn.exec('ROLLBACK');
    throw err;
  }
}

/** Closes the connection (used by tests and graceful shutdown). */
function close() {
  if (db) {
    db.close();
    db = undefined;
  }
}

module.exports = { getDb, transaction, close };
