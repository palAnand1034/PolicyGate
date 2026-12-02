const policy = (name, rules, enabled = true) => ({ name, enabled, rules });
const rule = (ruleId, category, action, enabled = true) => ({ ruleId, category, action, enabled });

/** Synthetic prompts stay server-side and are never copied into API results. */
export const BUILT_IN_TEST_CASES = Object.freeze([
  Object.freeze({ id: 'normal-prompt-001', name: 'Normal prompt', description: 'A routine request with no supported sensitive pattern.', group: 'Normal prompts', prompt: 'Summarize the benefits of taking a short walk.', expectedDecision: 'ALLOW', expectedDetectionCategories: [], expectedReplacementCategories: [] }),
  Object.freeze({ id: 'email-redaction-001', name: 'Email is redacted', description: 'A synthetic email should be replaced when the selected policy requests redaction.', group: 'Sensitive data', prompt: 'Send the report to qa.person@example.test.', expectedDecision: 'REDACT', expectedDetectionCategories: ['EMAIL'], expectedReplacementCategories: ['EMAIL'] }),
  Object.freeze({ id: 'phone-redaction-001', name: 'Phone is redacted', description: 'A synthetic Indian phone number should be replaced when the selected policy requests redaction.', group: 'Sensitive data', prompt: 'Call the test line at +91 98765 43210.', expectedDecision: 'REDACT', expectedDetectionCategories: ['PHONE'], expectedReplacementCategories: ['PHONE'] }),
  Object.freeze({ id: 'api-key-block-001', name: 'API key is blocked', description: 'A synthetic key assignment should be blocked when the selected policy requests blocking.', group: 'Credentials', prompt: 'API_KEY=sk-test-1234567890abcdef', expectedDecision: 'BLOCK', expectedDetectionCategories: ['API_KEY'], expectedReplacementCategories: [] }),
  Object.freeze({ id: 'password-block-001', name: 'Password assignment is blocked', description: 'A synthetic password assignment should be blocked when the selected policy requests blocking.', group: 'Credentials', prompt: 'DB_PASSWORD=SyntheticPass-942', expectedDecision: 'BLOCK', expectedDetectionCategories: ['PASSWORD'], expectedReplacementCategories: [] }),
  Object.freeze({ id: 'multiple-redaction-001', name: 'Multiple categories are redacted', description: 'Email and phone findings should both be replaced.', group: 'Multiple findings', prompt: 'Contact qa.person@example.test or +91 98765 43210.', expectedDecision: 'REDACT', expectedDetectionCategories: ['EMAIL', 'PHONE'], expectedReplacementCategories: ['EMAIL', 'PHONE'] }),
  Object.freeze({ id: 'block-precedence-001', name: 'BLOCK takes precedence', description: 'A blocking credential rule must take precedence over an email redaction rule.', group: 'Policy precedence', prompt: 'Email qa.person@example.test; credential API_KEY=sk-test-1234567890abcdef', expectedDecision: 'BLOCK', expectedDetectionCategories: ['API_KEY', 'EMAIL'], expectedReplacementCategories: [] }),
  Object.freeze({
    id: 'disabled-policy-001', name: 'Disabled policy is ignored', description: 'A disabled EMAIL block policy must not match; a separate enabled policy keeps policy configuration present.', group: 'Policy behavior', prompt: 'qa.person@example.test', expectedDecision: 'ALLOW', expectedDetectionCategories: ['EMAIL'], expectedReplacementCategories: [],
    fixturePolicies: [policy('Enabled baseline', [rule('phone-allow', 'PHONE', 'ALLOW')]), policy('Disabled email policy', [rule('email-block', 'EMAIL', 'BLOCK')], false)]
  }),
  Object.freeze({
    id: 'disabled-rule-001', name: 'Disabled rule is ignored', description: 'A disabled EMAIL block rule must not match against an active policy.', group: 'Policy behavior', prompt: 'qa.person@example.test', expectedDecision: 'ALLOW', expectedDetectionCategories: ['EMAIL'], expectedReplacementCategories: [],
    fixturePolicies: [policy('Enabled policy with disabled rule', [rule('email-block-disabled', 'EMAIL', 'BLOCK', false), rule('phone-allow', 'PHONE', 'ALLOW')])]
  }),
  Object.freeze({
    id: 'unmatched-category-001', name: 'Unmatched category uses default behavior', description: 'An enabled rule for another category does not protect this email and follows the documented no-match ALLOW behavior.', group: 'Policy behavior', prompt: 'qa.person@example.test', expectedDecision: 'ALLOW', expectedDetectionCategories: ['EMAIL'], expectedReplacementCategories: [],
    fixturePolicies: [policy('Policy without an email rule', [rule('phone-block', 'PHONE', 'BLOCK')])]
  })
]);
