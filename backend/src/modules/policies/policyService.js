import mongoose from 'mongoose';
import { Policy } from './policyModel.js';
import { validatePolicyInput, validatePolicyStatus } from './policyValidation.js';

export class PolicyNotFoundError extends Error {
  constructor() {
    super('Policy not found.');
    this.name = 'PolicyNotFoundError';
    this.status = 404;
    this.code = 'POLICY_NOT_FOUND';
  }
}

export class InvalidPolicyIdError extends Error {
  constructor() {
    super('Policy ID must be a 24-character hexadecimal MongoDB ID.');
    this.name = 'InvalidPolicyIdError';
    this.status = 400;
    this.code = 'INVALID_POLICY_ID';
  }
}

function assertPolicyId(id) {
  if (typeof id !== 'string' || !/^[a-f\d]{24}$/i.test(id) || !mongoose.isValidObjectId(id)) {
    throw new InvalidPolicyIdError();
  }
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
  }
  return value;
}

function rulesChanged(oldRules, newRules) {
  return JSON.stringify(stableValue(oldRules.map((rule) => rule.toObject ? rule.toObject() : rule))) !==
    JSON.stringify(stableValue(newRules));
}

/** Policy business operations. Model is injectable for focused service unit tests. */
export function createPolicyService(PolicyModel = Policy) {
  return {
    async create(input) {
      const fields = validatePolicyInput(input);
      return PolicyModel.create(fields);
    },

    async list() {
      return PolicyModel.find({}).sort({ updatedAt: -1, _id: 1 }).exec();
    },

    async getById(id) {
      assertPolicyId(id);
      const policy = await PolicyModel.findById(id).exec();
      if (!policy) throw new PolicyNotFoundError();
      return policy;
    },

    async update(id, input) {
      assertPolicyId(id);
      const fields = validatePolicyInput(input, { partial: true });
      const policy = await PolicyModel.findById(id).exec();
      if (!policy) throw new PolicyNotFoundError();

      if (fields.rules && rulesChanged(policy.rules, fields.rules)) policy.version += 1;
      for (const [field, value] of Object.entries(fields)) policy[field] = value;
      return policy.save();
    },

    async setEnabled(id, input) {
      assertPolicyId(id);
      const { enabled } = validatePolicyStatus(input);
      const policy = await PolicyModel.findById(id).exec();
      if (!policy) throw new PolicyNotFoundError();
      policy.enabled = enabled;
      return policy.save();
    },

    async remove(id) {
      assertPolicyId(id);
      const policy = await PolicyModel.findByIdAndDelete(id).exec();
      if (!policy) throw new PolicyNotFoundError();
    }
  };
}

export const policyService = createPolicyService();

const defaultPolicy = {
  name: 'PolicyGate Example Policy',
  description: 'Example prompt protections. Review and adjust these rules for your use case.',
  enabled: true,
  version: 1,
  systemKey: 'default-example-policy',
  rules: [
    { ruleId: 'default-email', category: 'EMAIL', action: 'REDACT', enabled: true },
    { ruleId: 'default-phone', category: 'PHONE', action: 'REDACT', enabled: true },
    { ruleId: 'default-api-key', category: 'API_KEY', action: 'BLOCK', enabled: true },
    { ruleId: 'default-password', category: 'PASSWORD', action: 'BLOCK', enabled: true }
  ]
};

/** Create the default policy once; subsequent runs preserve all administrator edits. */
export async function seedDefaultPolicy(PolicyModel = Policy) {
  const existing = await PolicyModel.findOne({ systemKey: defaultPolicy.systemKey }).select('+systemKey').exec();
  if (existing) return { created: false, policy: existing };

  try {
    const policy = await PolicyModel.create(defaultPolicy);
    return { created: true, policy };
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const policy = await PolicyModel.findOne({ systemKey: defaultPolicy.systemKey }).select('+systemKey').exec();
    if (!policy) throw error;
    return { created: false, policy };
  }
}
