import { randomUUID } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Propagate a valid caller UUID or create a fresh request correlation ID. */
export function requestId(req, res, next) {
  const incoming = req.get('x-request-id');
  req.requestId = typeof incoming === 'string' && UUID.test(incoming) ? incoming : randomUUID();
  res.set('x-request-id', req.requestId);
  next();
}
