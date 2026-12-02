/** Reject malformed JSON and non-object JSON request bodies at the API boundary. */
export function validateJson(req, res, next) {
  if (req.body === undefined || req.body === null) return next();
  if (typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: { code: 'INVALID_BODY', message: 'Request body must be a JSON object.' } });
  }
  next();
}
