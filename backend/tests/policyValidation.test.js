import { describe, expect, it } from 'vitest';
import { validatePolicyInput, validatePolicyStatus } from '../src/modules/policies/policyValidation.js';

const validRule = { ruleId: 'email-redact', category: 'EMAIL', action: 'REDACT' };

describe('policy input validation', () => {
  it('normalizes valid policy and rule defaults', () => {
    expect(validatePolicyInput({ name: '  Example  ', rules: [validRule] })).toEqual({
      name: 'Example',
      rules: [{ ...validRule, enabled: true }]
    });
  });

  it.each([
    ['unsupported category', { ...validRule, category: 'ADDRESS' }],
    ['unsupported action', { ...validRule, action: 'MASK' }],
    ['duplicate rule IDs', validRule]
  ])('rejects %s', (label, invalidRule) => {
    const rules = label === 'duplicate rule IDs' ? [invalidRule, { ...invalidRule }] : [invalidRule];
    expect(() => validatePolicyInput({ name: 'Example', rules })).toThrow();
  });

  it('rejects unknown fields and non-object configuration', () => {
    expect(() => validatePolicyInput({ name: 'Example', rules: [], systemKey: 'admin' })).toThrow(/unsupported field/);
    expect(() => validatePolicyInput({ name: 'Example', rules: [{ ...validRule, configuration: [] }] })).toThrow(/configuration/);
  });

  it('validates policy status requests strictly', () => {
    expect(validatePolicyStatus({ enabled: false })).toEqual({ enabled: false });
    expect(() => validatePolicyStatus({ enabled: 'false' })).toThrow(/enabled boolean/);
    expect(() => validatePolicyStatus({ enabled: true, name: 'ignored' })).toThrow(/enabled boolean/);
  });
});
