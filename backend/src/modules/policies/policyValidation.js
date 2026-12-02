export const POLICY_CATEGORIES = Object.freeze(['EMAIL', 'PHONE', 'API_KEY', 'PASSWORD']);
export const POLICY_ACTIONS = Object.freeze(['ALLOW', 'REDACT', 'BLOCK']);

const POLICY_FIELDS = new Set(['name', 'description', 'enabled', 'rules']);
const RULE_FIELDS = new Set(['ruleId', 'category', 'action', 'enabled', 'configuration']);

export class PolicyInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PolicyInputError';
    this.status = 400;
    this.code = 'INVALID_POLICY';
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function rejectUnknownFields(value, allowedFields, label) {
  const unknown = Object.keys(value).find((key) => !allowedFields.has(key));
  if (unknown) throw new PolicyInputError(`${label} contains an unsupported field: ${unknown}.`);
}

function validateRule(rule, index) {
  const label = `Rule ${index + 1}`;
  if (!isPlainObject(rule)) throw new PolicyInputError(`${label} must be an object.`);
  rejectUnknownFields(rule, RULE_FIELDS, label);
  if (typeof rule.ruleId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(rule.ruleId.trim())) {
    throw new PolicyInputError(`${label} must have a ruleId of 1 to 64 letters, numbers, underscores, or hyphens.`);
  }
  if (!POLICY_CATEGORIES.includes(rule.category)) {
    throw new PolicyInputError(`${label} category must be one of: ${POLICY_CATEGORIES.join(', ')}.`);
  }
  if (!POLICY_ACTIONS.includes(rule.action)) {
    throw new PolicyInputError(`${label} action must be one of: ${POLICY_ACTIONS.join(', ')}.`);
  }
  if (rule.enabled !== undefined && typeof rule.enabled !== 'boolean') {
    throw new PolicyInputError(`${label} enabled must be a boolean.`);
  }
  if (rule.configuration !== undefined && !isPlainObject(rule.configuration)) {
    throw new PolicyInputError(`${label} configuration must be a JSON object.`);
  }

  return {
    ruleId: rule.ruleId.trim(),
    category: rule.category,
    action: rule.action,
    enabled: rule.enabled ?? true,
    ...(rule.configuration === undefined ? {} : { configuration: rule.configuration })
  };
}

/** Validate and normalize fields accepted by policy create/update endpoints. */
export function validatePolicyInput(input, { partial = false } = {}) {
  if (!isPlainObject(input)) throw new PolicyInputError('Policy body must be a JSON object.');
  rejectUnknownFields(input, POLICY_FIELDS, 'Policy');
  if (partial && Object.keys(input).length === 0) throw new PolicyInputError('At least one policy field must be provided.');
  if (!partial && (typeof input.name !== 'string' || !input.name.trim())) {
    throw new PolicyInputError('Policy name is required.');
  }
  if (input.name !== undefined && (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 100)) {
    throw new PolicyInputError('Policy name must be between 1 and 100 characters.');
  }
  if (input.description !== undefined && (typeof input.description !== 'string' || input.description.length > 500)) {
    throw new PolicyInputError('Policy description must be a string of at most 500 characters.');
  }
  if (input.enabled !== undefined && typeof input.enabled !== 'boolean') {
    throw new PolicyInputError('Policy enabled must be a boolean.');
  }
  if (!partial && input.rules === undefined) throw new PolicyInputError('Policy rules must be an array.');
  if (input.rules !== undefined && !Array.isArray(input.rules)) {
    throw new PolicyInputError('Policy rules must be an array.');
  }
  if (input.rules?.length > 64) throw new PolicyInputError('A policy can contain at most 64 rules.');

  const validated = {};
  if (input.name !== undefined) validated.name = input.name.trim();
  if (input.description !== undefined) validated.description = input.description.trim();
  if (input.enabled !== undefined) validated.enabled = input.enabled;
  if (input.rules !== undefined) {
    validated.rules = input.rules.map(validateRule);
    const ids = validated.rules.map((rule) => rule.ruleId);
    if (new Set(ids).size !== ids.length) throw new PolicyInputError('Rule identifiers must be unique within a policy.');
  }
  return validated;
}

/** Validate the body used by PATCH /:id/status. */
export function validatePolicyStatus(input) {
  if (!isPlainObject(input) || Object.keys(input).length !== 1 || typeof input.enabled !== 'boolean') {
    throw new PolicyInputError('Status request must contain only an enabled boolean.');
  }
  return { enabled: input.enabled };
}
