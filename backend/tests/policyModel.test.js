import { describe, expect, it } from 'vitest';
import { Policy } from '../src/modules/policies/policyModel.js';

describe('Policy Mongoose model', () => {
  it('applies defaults to policy and rule fields', () => {
    const policy = new Policy({
      name: 'Example',
      rules: [{ ruleId: 'email-rule', category: 'EMAIL', action: 'REDACT' }]
    });

    expect(policy.enabled).toBe(true);
    expect(policy.version).toBe(1);
    expect(policy.rules[0].enabled).toBe(true);
    expect(policy.validateSync()).toBeUndefined();
  });

  it('rejects unsupported categories, actions, and non-object configuration', () => {
    const policy = new Policy({
      name: 'Invalid',
      rules: [
        { ruleId: 'bad-category', category: 'ADDRESS', action: 'BLOCK' },
        { ruleId: 'bad-action', category: 'EMAIL', action: 'MASK' },
        { ruleId: 'bad-config', category: 'PHONE', action: 'REDACT', configuration: [] }
      ]
    });

    const error = policy.validateSync();
    expect(error.errors['rules.0.category']).toBeDefined();
    expect(error.errors['rules.1.action']).toBeDefined();
    expect(error.errors['rules.2.configuration']).toBeDefined();
  });

  it('requires a non-empty name and valid rule identifiers', () => {
    const policy = new Policy({
      name: '   ',
      rules: [{ ruleId: '', category: 'PASSWORD', action: 'BLOCK' }]
    });

    const error = policy.validateSync();
    expect(error.errors.name).toBeDefined();
    expect(error.errors['rules.0.ruleId']).toBeDefined();
  });
});
