import { HttpError } from '../utils/httpError.js';
import { config } from '../config/env.js';

export function notFoundHandler(req, _res, next) {
  next(new HttpError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ message: err.message, ...(err.errors ? { errors: err.errors } : {}) });
  }
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ message: 'Malformed JSON body.' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ message: 'Request body too large.' });
  if (err?.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'Duplicate record.' });

  console.error('[error]', err);
  return res.status(500).json({
    message: 'Internal server error.',
    ...(config.env !== 'production' ? { detail: err?.message } : {}),
  });
}
