/** Validate the policy-source envelope before running any built-in cases. */
export function validateTestBenchRequest(req, res, next) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: { code: 'INVALID_TEST_BENCH_INPUT', message: 'Request body must be an object.' } });
  }
  const hasIds = Object.hasOwn(body, 'policyIds');
  const hasPolicies = Object.hasOwn(body, 'policies');
  if (hasIds === hasPolicies || Object.keys(body).some((key) => !['policyIds', 'policies'].includes(key))) {
    return res.status(400).json({ error: { code: 'INVALID_TEST_BENCH_INPUT', message: 'Provide exactly one of policyIds or policies.' } });
  }
  next();
}
