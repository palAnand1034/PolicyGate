import { describe, expect, it } from 'vitest';
import { evaluatePolicies, PolicyEvaluationInputError } from '../src/modules/policies/policyEngine.js';

const finding = (category, start = 0, match = 'synthetic-sensitive') => ({
  category, start, end: start + match.length, match, detector: 'synthetic', confidence: 0.9
});
const policy = (id, rules, enabled = true) => ({ _id: id, enabled, rules });
const rule = (ruleId, category, action, enabled = true) => ({ ruleId, category, action, enabled });

describe('Policy Evaluation Engine', () => {
  it('allows when no findings exist', () => {
    expect(evaluatePolicies([], [])).toMatchObject({ decision: 'ALLOW', reasonCode: 'NO_FINDINGS' });
  });

  it('blocks findings when no enabled policy exists', () => {
    expect(evaluatePolicies([finding('EMAIL')], [policy('p1', [], false)])).toMatchObject({
      decision: 'BLOCK', reasonCode: 'POLICY_NOT_CONFIGURED', unmatchedCategories: ['EMAIL']
    });
  });

  it('allows unmatched categories and reports them', () => {
    expect(evaluatePolicies([finding('CUSTOM_SECRET')], [policy('p1', [rule('r1', 'EMAIL', 'BLOCK')])])).toMatchObject({
      decision: 'ALLOW', reasonCode: 'NO_MATCHING_RULE', unmatchedCategories: ['CUSTOM_SECRET']
    });
  });

  it.each(['ALLOW', 'REDACT', 'BLOCK'])('applies a matching %s rule', (action) => {
    expect(evaluatePolicies([finding('email')], [policy('p1', [rule('r1', 'EMAIL', action)])])).toMatchObject({
      decision: action, reasonCode: `RULE_${action}`, winningRule: { policyId: 'p1', ruleId: 'r1', action }
    });
  });

  it('uses BLOCK > REDACT > ALLOW and never lets ALLOW override stronger actions', () => {
    const result = evaluatePolicies([finding('EMAIL')], [policy('p1', [
      rule('allow', 'EMAIL', 'ALLOW'), rule('redact', 'EMAIL', 'REDACT'), rule('block', 'EMAIL', 'BLOCK')
    ])]);
    expect(result.decision).toBe('BLOCK');
    expect(result.matchedRules.map(({ action }) => action)).toEqual(['ALLOW', 'BLOCK', 'REDACT']);
  });

  it('uses REDACT over ALLOW', () => {
    expect(evaluatePolicies([finding('EMAIL')], [policy('p1', [
      rule('allow', 'EMAIL', 'ALLOW'), rule('redact', 'EMAIL', 'REDACT')
    ])])).toMatchObject({ decision: 'REDACT', winningRule: { ruleId: 'redact' } });
  });

  it('evaluates multiple findings and reports unmatched categories', () => {
    const result = evaluatePolicies([finding('EMAIL', 0), finding('PHONE', 30), finding('CUSTOM_SECRET', 60)], [
      policy('p1', [rule('email', 'EMAIL', 'REDACT'), rule('phone', 'PHONE', 'ALLOW')])
    ]);
    expect(result.decision).toBe('REDACT');
    expect(result.matchedFindings.map(({ category }) => category)).toEqual(['EMAIL', 'PHONE']);
    expect(result.unmatchedCategories).toEqual(['CUSTOM_SECRET']);
  });

  it('preserves references from multiple enabled policies matching one finding', () => {
    const result = evaluatePolicies([finding('EMAIL')], [
      policy('p2', [rule('r2', 'EMAIL', 'REDACT')]), policy('p1', [rule('r1', 'EMAIL', 'ALLOW')])
    ]);
    expect(result.matchedRules).toEqual([
      { category: 'EMAIL', policyId: 'p1', ruleId: 'r1', action: 'ALLOW' },
      { category: 'EMAIL', policyId: 'p2', ruleId: 'r2', action: 'REDACT' }
    ]);
  });

  it('ignores disabled policies and disabled rules', () => {
    const result = evaluatePolicies([finding('EMAIL')], [
      policy('disabled-policy', [rule('block', 'EMAIL', 'BLOCK')], false),
      policy('enabled-policy', [rule('disabled-rule', 'EMAIL', 'BLOCK', false)])
    ]);
    expect(result).toMatchObject({ decision: 'ALLOW', reasonCode: 'NO_MATCHING_RULE' });
  });

  it('orders matches and breaks winning-action ties by policy ID then rule ID', () => {
    const policies = [
      policy('p2', [rule('z-rule', 'EMAIL', 'BLOCK'), rule('a-rule', 'EMAIL', 'BLOCK')]),
      policy('p1', [rule('z-rule', 'EMAIL', 'BLOCK')])
    ];
    const first = evaluatePolicies([finding('EMAIL', 0), finding('EMAIL', 50)], policies);
    const second = evaluatePolicies([finding('EMAIL', 0), finding('EMAIL', 50)], policies);
    expect(first).toEqual(second);
    expect(first.winningRule).toEqual({ policyId: 'p1', ruleId: 'z-rule', action: 'BLOCK' });
    expect(first.matchedRules.map(({ policyId, ruleId }) => [policyId, ruleId])).toEqual([
      ['p1', 'z-rule'], ['p2', 'a-rule'], ['p2', 'z-rule'],
      ['p1', 'z-rule'], ['p2', 'a-rule'], ['p2', 'z-rule']
    ]);
  });

  it('does not include raw matched text or mutate inputs', () => {
    const inputFinding = finding('PASSWORD', 5, 'SyntheticSecretValue');
    const inputPolicy = policy('p1', [rule('r1', 'PASSWORD', 'BLOCK')]);
    const before = structuredClone({ inputFinding, inputPolicy });
    const result = evaluatePolicies([inputFinding], [inputPolicy]);
    expect(JSON.stringify(result)).not.toContain('SyntheticSecretValue');
    expect(result.matchedFindings[0]).not.toHaveProperty('match');
    expect({ inputFinding, inputPolicy }).toEqual(before);
  });

  it.each([
    [null, []], [[], null], [[{}], []], [[finding('EMAIL')], [{ enabled: true, rules: [] }]],
    [[finding('EMAIL')], [policy('p1', [{ ruleId: 'bad', category: 'EMAIL', action: 'UNKNOWN', enabled: true }])]],
    [[finding('EMAIL')], [policy('p1', [{ ruleId: 'bad', category: 'EMAIL', action: 'BLOCK' }])]],
    [[{ category: 'EMAIL', start: -1 }], []]
  ])('rejects malformed inputs', (findings, policies) => {
    expect(() => evaluatePolicies(findings, policies)).toThrow(PolicyEvaluationInputError);
  });
});
