import { describe, expect, it, vi } from 'vitest';
import { createAuditService, serializeAuditEvent } from '../src/modules/audit/auditService.js';

describe('Audit service safe projection', () => {
  it('stores only explicit safe fields and excludes prompt-like properties', async () => {
    let saved;
    const service = createAuditService({ create: vi.fn(async (event) => { saved = event; return event; }) }, { isConnected: () => true });
    await service.record({
      requestId: '93ab106b-3f3f-48d2-8f4a-b0821d7f1010', outcome: 'SANITIZED', policyDecision: 'REDACT',
      reasonCode: 'RULE_REDACT', matchedCategories: ['EMAIL'],
      policyReferences: [{ policyId: 'policy1', ruleId: 'rule1', category: 'EMAIL', action: 'REDACT', match: 'secret@example.test' }],
      policyVersions: [{ policyId: 'policy1', version: 2 }], replacementCounts: { EMAIL: 1 },
      provider: { name: 'Mock', type: 'mock' }, durationMs: 8, prompt: 'secret@example.test', sanitizedPrompt: 'redacted', response: 'private', findings: [{ match: 'secret@example.test' }]
    });
    expect(saved).not.toHaveProperty('prompt');
    expect(saved).not.toHaveProperty('sanitizedPrompt');
    expect(saved).not.toHaveProperty('response');
    expect(saved).not.toHaveProperty('findings');
    expect(saved.policyReferences[0]).toEqual({ policyId: 'policy1', ruleId: 'rule1', category: 'EMAIL', action: 'REDACT' });
    expect(JSON.stringify(saved)).not.toContain('secret@example.test');
  });

  it('serializes database events with a response allowlist', () => {
    const output = serializeAuditEvent({ eventId: 'id', outcome: 'ALLOWED', prompt: 'no', apiKey: 'no', __v: 3 });
    expect(output).toEqual({ eventId: 'id', outcome: 'ALLOWED' });
  });
});
