import { createApp } from './app.js';
import { config } from './config.js';
import { openDatabase } from './db/index.js';
import pino from 'pino';
import { createAIProvider } from './ai/index.js';

const logger = pino({ level: config.nodeEnv === 'production' ? 'info' : 'debug' });
const db = openDatabase(config.databasePath);
const app = createApp({ config, db, provider: createAIProvider(config), logger });
const server = app.listen(config.port, () => {
  logger.info({ port: config.port }, 'BriefReady server listening');
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Graceful shutdown started');
  server.close((error) => {
    if (error) {
      logger.error({ errorCode: 'SHUTDOWN_FAILED' }, 'HTTP server did not close cleanly');
      process.exitCode = 1;
    }
    try {
      db.pragma('wal_checkpoint(TRUNCATE)');
      db.close();
    } catch {
      logger.error({ errorCode: 'DATABASE_CLOSE_FAILED' }, 'Database did not close cleanly');
      process.exitCode = 1;
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
