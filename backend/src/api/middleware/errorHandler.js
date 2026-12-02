/** Return safe API errors without exposing stack traces or internal details. */
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const status = Number.isInteger(error.status) ? error.status : 500;
  const code = status >= 500 ? 'INTERNAL_ERROR' : (error.code ?? 'REQUEST_ERROR');
  const message = status >= 500 ? 'The server could not complete the request.' : error.message;
  if (status >= 500) console.error('Unhandled API error:', error.name ?? 'Error');
  res.status(status).json({ error: { code, message } });
}
