const app = require('./app');
const config = require('./config');
const db = require('./db');

// Open the database (and apply the schema) before accepting traffic.
db.getDb();

const server = app.listen(config.port, () => {
  console.log(`Insurance Claim API listening on http://localhost:${config.port}`);
  console.log(`Swagger docs:            http://localhost:${config.port}/docs`);
});

function shutdown(signal) {
  console.log(`${signal} received, shutting down...`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
