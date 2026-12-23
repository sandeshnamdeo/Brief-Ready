import { rateLimit } from 'express-rate-limit';
import { AppError } from '../services/errors.js';

function createLimiter(windowMs, limit, message) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError(429, 'RATE_LIMITED', message)),
  });
}

/**
 * Creates short-window API limiters; analysis has a tighter dedicated limit.
 * @param {object} config
 */
export function createRateLimiters(config) {
  return {
    api: createLimiter(60_000, config.rateApiPerMin, 'Too many requests. Please try again in a minute.'),
    analyze: createLimiter(60_000, config.rateAnalyzePerMin, 'Too many analyses. Please try again in a minute.'),
  };
}
