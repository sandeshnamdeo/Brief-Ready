import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import pino from 'pino';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAIProvider } from './ai/index.js';
import { config as defaultConfig } from './config.js';
import { openDatabase } from './db/index.js';
import { errorHandler, requestIdMiddleware } from './middleware/errorHandler.js';
import { originCheck } from './middleware/originCheck.js';
import { createRateLimiters } from './middleware/rateLimit.js';
import { sessionMiddleware } from './middleware/session.js';
import { createAnalysesRouter } from './routes/analyses.js';
import { createHealthRouter } from './routes/health.js';
import { AppError } from './services/errors.js';

const publicDir = resolve(dirname(fileURLToPath(import.meta.url)), '../public');

/**
 * Creates the Express application and its injected backend dependencies.
 * @param {{config?: object, db?: import('better-sqlite3').Database, provider?: object, logger?: import('pino').Logger}} [options]
 */
export function createApp(options = {}) {
  const config = options.config || defaultConfig;
  const db = options.db || openDatabase(config.databasePath);
  const provider = options.provider || createAIProvider(config);
  const logger = options.logger || pino({ level: config.nodeEnv === 'test' ? 'silent' : 'info' });
  const context = { config, db, provider, logger };
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  app.use((req, _res, next) => {
    req.log = logger;
    next();
  });
  app.use(requestIdMiddleware());
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdnjs.cloudflare.com', 'https://cdn.jsdelivr.net'],
        scriptSrcAttr: ["'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  }));
  app.use(cookieParser(config.sessionSecret));
  app.use(sessionMiddleware({ db, config }));
  app.use('/api', originCheck(config));

  const limiters = createRateLimiters(config);
  app.use('/api', limiters.api);
  app.use('/api/analyses/import', express.json({ limit: '1mb', type: 'application/json' }));
  app.use('/api', express.json({ limit: '64kb', type: 'application/json' }));

  app.use('/api/health', createHealthRouter(db));
  app.post('/api/analyses', limiters.analyze, (_req, _res, next) => next());
  app.use('/api/analyses', createAnalysesRouter(context));
  app.use('/api', (_req, _res, next) => next(new AppError(404, 'NOT_FOUND', 'That page could not be found.')));
  app.use(express.static(publicDir, { index: 'index.html', maxAge: config.nodeEnv === 'production' ? '1h' : 0 }));
  app.use(errorHandler);

  app.locals.db = db;
  app.locals.logger = logger;
  return app;
}
