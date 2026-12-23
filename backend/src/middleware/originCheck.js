import { AppError } from '../services/errors.js';

/**
 * Requires JSON and an exact configured Origin for state-changing requests.
 * @param {object} config
 */
export function originCheck(config) {
  return (req, _res, next) => {
    if (!['POST', 'PATCH'].includes(req.method)) return next();
    if (!req.is('application/json')) {
      return next(new AppError(415, 'UNSUPPORTED_TYPE', 'Please send this request as JSON.'));
    }
    if (req.get('origin') !== config.appOrigin) {
      return next(new AppError(403, 'BAD_ORIGIN', 'This request came from an unrecognized website.'));
    }
    return next();
  };
}
