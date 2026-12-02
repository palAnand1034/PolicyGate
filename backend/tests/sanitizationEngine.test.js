import { describe, expect, it } from 'vitest';
import { sanitizeText, SanitizationInputError } from '../src/modules/sanitization/sanitizationEngine.js';

const decision = (action, categories, reasonCode = `RULE_${action}`) => ({
  decision: action,
  reasonCode,
  matchedRules: categories.map((category, index) => ({ category, policyId: `policy-${index}`, ruleId: `rule-${index}`, action }))
});

function finding(text, category, value, fromIndex = 0) {
  const start = text.indexOf(value, fromIndex);
  return { category, start, end: start + value.length, match: value, detector: 'synthetic', confidence: 0.95 };
}

describe('Sanitization Engine', () => {
  it('returns original text unchanged for ALLOW', () => {
    const text = 'contact alice@example.test';
    const result = sanitizeText({ text, findings: [finding(text, 'EMAIL', 'alice@example.test')], decision: decision('ALLOW', ['EMAIL']) });
    expect(result).toMatchObject({ status: 'ALLOWED', sanitizedText: text, replacementsApplied: false, replacementCounts: {}, placeholders: [] });
  });

  it.each([
    ['EMAIL', 'alice@example.test'], ['PHONE', '+91 98765 43210'],
    ['API_KEY', 'sk-test-1234567890abcdef'], ['PASSWORD', 'SyntheticPass-942']
  ])('redacts a %s finding', (category, value) => {
    const text = `value=${value}.`;
    const result = sanitizeText({ text, findings: [finding(text, category, value)], decision: decision('REDACT', [category]) });
    expect(result.status).toBe('SANITIZED');
    expect(result.sanitizedText).toBe(`value=[${category}_001].`);
    expect(result.replacementCounts).toEqual({ [category]: 1 });
    expect(JSON.stringify(result.placeholders)).not.toContain(value);
  });

  it('redacts multiple categories while preserving unaffected text', () => {
    const text = 'email alice@example.test phone +91 98765 43210';
    const findings = [finding(text, 'EMAIL', 'alice@example.test'), finding(text, 'PHONE', '+91 98765 43210')];
    const result = sanitizeText({ text, findings, decision: decision('REDACT', ['EMAIL', 'PHONE']) });
    expect(result.sanitizedText).toBe('email [EMAIL_001] phone [PHONE_001]');
    expect(result.replacementCounts).toEqual({ EMAIL: 1, PHONE: 1 });
  });

  it('uses the same placeholder for repeated exact values in one category', () => {
    const value = 'same@example.test';
    const text = `${value} and ${value}`;
    const findings = [finding(text, 'EMAIL', value), finding(text, 'EMAIL', value, value.length)];
    const result = sanitizeText({ text, findings, decision: decision('REDACT', ['EMAIL']) });
    expect(result.sanitizedText).toBe('[EMAIL_001] and [EMAIL_001]');
    expect(result.placeholders).toEqual([{ category: 'EMAIL', placeholder: '[EMAIL_001]', occurrences: 2 }]);
    expect(result.replacementCounts).toEqual({ EMAIL: 2 });
  });

  it('assigns distinct placeholders to different values in a category', () => {
    const text = 'a@example.test b@example.test';
    const findings = [finding(text, 'EMAIL', 'a@example.test'), finding(text, 'EMAIL', 'b@example.test')];
    const result = sanitizeText({ text, findings, decision: decision('REDACT', ['EMAIL']) });
    expect(result.sanitizedText).toBe('[EMAIL_001] [EMAIL_002]');
  });

  it('keeps ALLOW findings unchanged while redacting findings with REDACT action', () => {
    const text = 'alice@example.test and +91 98765 43210';
    const findings = [finding(text, 'EMAIL', 'alice@example.test'), finding(text, 'PHONE', '+91 98765 43210')];
    const policyDecision = {
      decision: 'REDACT', reasonCode: 'RULE_REDACT', matchedRules: [
        { category: 'EMAIL', policyId: 'p1', ruleId: 'allow-email', action: 'ALLOW' },
        { category: 'PHONE', policyId: 'p1', ruleId: 'redact-phone', action: 'REDACT' }
      ]
    };
    const result = sanitizeText({ text, findings, decision: policyDecision });
    expect(result.sanitizedText).toBe('alice@example.test and [PHONE_001]');
  });

  it('returns no usable text for BLOCK, even when matching rules also request redaction', () => {
    const text = 'alice@example.test';
    const result = sanitizeText({ text, findings: [finding(text, 'EMAIL', text)], decision: {
      decision: 'BLOCK', reasonCode: 'RULE_BLOCK', matchedRules: [
        { category: 'EMAIL', policyId: 'p1', ruleId: 'redact', action: 'REDACT' },
        { category: 'EMAIL', policyId: 'p2', ruleId: 'block', action: 'BLOCK' }
      ]
    } });
    expect(result).toMatchObject({ status: 'BLOCKED', sanitizedText: null, replacementsApplied: false });
    expect(JSON.stringify(result)).not.toContain(text);
  });

  it('handles empty findings with an allow decision', () => {
    expect(sanitizeText({ text: 'safe', findings: [], decision: decision('ALLOW', [], 'NO_FINDINGS') })).toMatchObject({
      status: 'ALLOWED', sanitizedText: 'safe', replacementsApplied: false
    });
  });

  it('rejects invalid, out-of-bounds, or mismatched spans without exposing values', () => {
    const secret = 'SyntheticSecretValue';
    for (const invalid of [
      { category: 'PASSWORD', start: -1, end: 4, match: secret },
      { category: 'PASSWORD', start: 0, end: 999, match: secret },
      { category: 'PASSWORD', start: 0, end: 4, match: secret }
    ]) {
      try {
        sanitizeText({ text: secret, findings: [invalid], decision: decision('REDACT', ['PASSWORD']) });
        throw new Error('Expected invalid span to fail.');
      } catch (error) {
        expect(error).toBeInstanceOf(SanitizationInputError);
        expect(error.message).not.toContain(secret);
      }
    }
  });

  it('rejects overlapping redaction findings instead of corrupting the text', () => {
    const text = 'SyntheticSecretValue';
    const findings = [
      { category: 'PASSWORD', start: 0, end: 14, match: text.slice(0, 14) },
      { category: 'API_KEY', start: 8, end: text.length, match: text.slice(8) }
    ];
    expect(() => sanitizeText({ text, findings, decision: decision('REDACT', ['PASSWORD', 'API_KEY']) }))
      .toThrow('Redaction findings overlap');
  });

  it('rejects a redaction span overlapping a finding whose action is ALLOW', () => {
    const text = 'SyntheticSecretValue';
    const findings = [
      { category: 'PASSWORD', start: 0, end: 14, match: text.slice(0, 14) },
      { category: 'API_KEY', start: 8, end: text.length, match: text.slice(8) }
    ];
    const mixed = { decision: 'REDACT', reasonCode: 'RULE_REDACT', matchedRules: [
      { category: 'PASSWORD', policyId: 'p', ruleId: 'redact', action: 'REDACT' },
      { category: 'API_KEY', policyId: 'p', ruleId: 'allow', action: 'ALLOW' }
    ] };
    expect(() => sanitizeText({ text, findings, decision: mixed })).toThrow(SanitizationInputError);
  });

  it('produces deterministic output independent of finding input order', () => {
    const text = 'b@example.test then a@example.test';
    const first = [finding(text, 'EMAIL', 'b@example.test'), finding(text, 'EMAIL', 'a@example.test')];
    const second = [...first].reverse();
    const policyDecision = decision('REDACT', ['EMAIL']);
    expect(sanitizeText({ text, findings: first, decision: policyDecision }))
      .toEqual(sanitizeText({ text, findings: second, decision: policyDecision }));
  });

  it('does not mutate input text, findings, or decision', () => {
    const text = 'alice@example.test';
    const findings = [finding(text, 'EMAIL', text)];
    const policyDecision = decision('REDACT', ['EMAIL']);
    const before = structuredClone({ findings, policyDecision });
    sanitizeText({ text, findings, decision: policyDecision });
    expect({ findings, policyDecision }).toEqual(before);
  });

  it('does not place original sensitive values in placeholder metadata or errors', () => {
    const secret = 'SyntheticSecretValue';
    const text = `password=${secret}`;
    const result = sanitizeText({ text, findings: [finding(text, 'PASSWORD', secret)], decision: decision('REDACT', ['PASSWORD']) });
    expect(JSON.stringify(result.placeholders)).not.toContain(secret);
    try {
      sanitizeText({ text, findings: [{ category: 'PASSWORD', start: 9, end: 99, match: secret }], decision: decision('REDACT', ['PASSWORD']) });
    } catch (error) {
      expect(error.message).not.toContain(secret);
    }
  });

  it.each([null, {}, { decision: 'NOPE', reasonCode: 'BAD', matchedRules: [] },
    { decision: 'REDACT', reasonCode: 'RULE_REDACT', matchedRules: [] },
    { decision: 'ALLOW', reasonCode: 'RULE_ALLOW', matchedRules: [{ category: 'EMAIL', policyId: 'p', ruleId: 'r', action: 'BLOCK' }] }
  ])('fails safely for malformed policy decisions', (invalidDecision) => {
    expect(() => sanitizeText({ text: 'safe', findings: [], decision: invalidDecision })).toThrow(SanitizationInputError);
  });
});
