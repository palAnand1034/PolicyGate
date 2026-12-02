const MAX_MESSAGE_LENGTH = 100_000;

/** Validate the text-only Gateway request without logging user content. */
export function validateGatewayChat(req, res, next) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.message !== 'string') {
    return res.status(400).json({ error: { code: 'INVALID_GATEWAY_INPUT', message: 'Request body must contain message as a string.' } });
  }
  if (Object.keys(body).some((key) => key !== 'message')) {
    return res.status(400).json({ error: { code: 'INVALID_GATEWAY_INPUT', message: 'Only the message field is supported.' } });
  }
  if (body.message.trim().length === 0) {
    return res.status(400).json({ error: { code: 'INVALID_GATEWAY_INPUT', message: 'Message must not be empty.' } });
  }
  if (body.message.length > MAX_MESSAGE_LENGTH) {
    return res.status(413).json({ error: { code: 'GATEWAY_INPUT_TOO_LARGE', message: 'Message must not exceed 100000 characters.' } });
  }
  next();
}
