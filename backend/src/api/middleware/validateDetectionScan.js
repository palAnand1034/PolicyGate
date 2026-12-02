const MAX_SCAN_LENGTH = 100_000;

/** Validate scan input before invoking any detector. No request text is logged. */
export function validateDetectionScan(req, res, next) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.text !== 'string') {
    return res.status(400).json({ error: { code: 'INVALID_DETECTION_INPUT', message: 'Request body must contain text as a string.' } });
  }
  if (Object.keys(body).some((key) => key !== 'text')) {
    return res.status(400).json({ error: { code: 'INVALID_DETECTION_INPUT', message: 'Only the text field is supported.' } });
  }
  if (body.text.length > MAX_SCAN_LENGTH) {
    return res.status(413).json({ error: { code: 'DETECTION_INPUT_TOO_LARGE', message: 'Text must not exceed 100000 characters.' } });
  }
  next();
}
