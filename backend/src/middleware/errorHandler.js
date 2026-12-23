import { randomUUID } from 'node:crypto';
import { ZodError } from 'zod';
import { AppError } from '../services/errors.js';

/**
 * Adds a request identifier without logging request content or cookies.
 */
export function requestIdMiddleware() {
  return (req, res, next) => {
    req.requestId = randomUUID();
    req.startedAt = Date.now();
    res.setHeader('X-Request-Id', req.requestId);
    res.on('finish', () => {
      req.log?.info({
        requestId: req.requestId,
        route: `${req.baseUrl || ''}${req.route?.path || req.path}`,
        status: res.statusCode,
        durationMs: Date.now() - req.startedAt,
      }, 'HTTP request completed');
    });
    next();
  };
}

/**
 * Converts application, parser, and validation failures into safe API errors.
 * @param {Error} error
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} _next
 */
export function errorHandler(error, req, res, _next) {
  let appError = error instanceof AppError ? error : null;
  if (!appError && error instanceof ZodError) {
    appError = new AppError(400, 'VALIDATION_ERROR', 'Please check the information and try again.');
  } else if (!appError && error?.type === 'entity.too.large') {
    appError = new AppError(413, 'TOO_LARGE', 'That request is too large. Please shorten it and try again.');
  } else if (!appError && error?.type === 'entity.parse.failed') {
    appError = new AppError(400, 'VALIDATION_ERROR', 'The request could not be read. Please check its JSON format.');
  } else if (!appError && error?.type === 'encoding.unsupported') {
    appError = new AppError(415, 'UNSUPPORTED_TYPE', 'This request format is not supported.');
  }
  if (!appError) {
    appError = new AppError(500, 'INTERNAL', 'Something went wrong. Please try again.');
  }

  req.log?.error({
    requestId: req.requestId,
    route: `${req.baseUrl || ''}${req.route?.path || req.path}`,
    status: appError.status,
    errorCode: appError.code,
  }, 'Request failed');
  res.status(appError.status).json({
    error: {
      code: appError.code,
      message: appError.message,
      requestId: req.requestId || randomUUID(),
    },
  });
}
