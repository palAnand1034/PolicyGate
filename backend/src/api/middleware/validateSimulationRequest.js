const MAX_MESSAGE_LENGTH = 100_000;

/** Validate the text and policy-selection envelope; detailed policy validation lives in the service. */
export function validateSimulationRequest(req, res, next) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.message !== 'string') {
    return res.status(400).json({ error: { code: 'INVALID_SIMULATION_INPUT', message: 'Request body must contain message as a string.' } });
  }
  if (body.message.trim().length === 0) {
    return res.status(400).json({ error: { code: 'INVALID_SIMULATION_INPUT', message: 'Message must not be empty.' } });
  }
  if (body.message.length > MAX_MESSAGE_LENGTH) {
    return res.status(413).json({ error: { code: 'SIMULATION_INPUT_TOO_LARGE', message: 'Message must not exceed 100000 characters.' } });
  }
  const hasPolicyIds = Object.hasOwn(body, 'policyIds');
  const hasPolicies = Object.hasOwn(body, 'policies');
  if (hasPolicyIds === hasPolicies || Object.keys(body).some((key) => !['message', 'policyIds', 'policies'].includes(key))) {
    return res.status(400).json({ error: { code: 'INVALID_SIMULATION_INPUT', message: 'Provide message and exactly one of policyIds or policies.' } });
  }
  next();
}
