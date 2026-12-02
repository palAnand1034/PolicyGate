import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createSimulationService } from '../src/modules/simulation/simulationService.js';
import { mockProvider } from '../src/modules/providers/mockProvider.js';

const emailRule = (action, enabled = true) => ({ ruleId: `email-${action.toLowerCase()}`, category: 'EMAIL', action, enabled });
const policy = (rules, enabled = true, id = '64b000000000000000000001') => ({ _id: id, enabled, rules });
const temporary = (rules, enabled = true) => ({ name: 'Temporary simulation policy', enabled, rules });

function setup({ storedPolicies = [], detector, sanitizer, evaluator } = {}) {
  const policyStore = { list: vi.fn(async () => storedPolicies), create: vi.fn(), update: vi.fn(), remove: vi.fn() };
  const simulation = createSimulationService({ policies: policyStore, detector, sanitizer, evaluator });
  return { app: createApp({ simulation }), policyStore };
}

afterEach(() => vi.restoreAllMocks());

describe('POST /api/simulation/run', () => {
  it('returns an ALLOW simulation without a sanitized prompt preview', async () => {
    const { app } = setup();
    const response = await request(app).post('/api/simulation/run').send({
      message: 'A safe synthetic message.', policies: [temporary([emailRule('BLOCK')])]
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ simulation: true, status: 'ALLOWED', decision: 'ALLOW', reasonCode: 'NO_FINDINGS', sanitizedText: null });
  });

  it('redacts email and returns safe finding and placeholder metadata', async () => {
    const secret = 'alice@example.test';
    const { app } = setup();
    const response = await request(app).post('/api/simulation/run').send({
      message: `Contact ${secret}`, policies: [temporary([emailRule('REDACT')])]
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      simulation: true, status: 'SANITIZED', decision: 'REDACT',
      sanitizedText: 'Contact [EMAIL_001]', placeholders: [{ category: 'EMAIL', placeholder: '[EMAIL_001]', occurrences: 1 }],
      findings: [{ category: 'EMAIL', detector: 'email' }]
    });
    expect(JSON.stringify(response.body)).not.toContain(secret);
    expect(response.body.findings[0]).not.toHaveProperty('match');
  });

  it('omits the preview when an ALLOW or unmatched finding would still expose a raw value', async () => {
    const email = 'alice@example.test';
    const phone = '+91 98765 43210';
    const { app } = setup();
    const response = await request(app).post('/api/simulation/run').send({
      message: `${email} ${phone}`,
      policies: [temporary([emailRule('REDACT'), { ruleId: 'phone-allow', category: 'PHONE', action: 'ALLOW', enabled: true }])]
    });
    expect(response.body).toMatchObject({ decision: 'REDACT', sanitizedText: null, previewOmitted: true });
    expect(JSON.stringify(response.body)).not.toContain(email);
    expect(JSON.stringify(response.body)).not.toContain(phone);
  });

  it('reports BLOCK without returning a prompt preview', async () => {
    const secret = 'sk-test-1234567890abcdef';
    const { app } = setup();
    const response = await request(app).post('/api/simulation/run').send({
      message: `API_KEY=${secret}`, policies: [temporary([{ ruleId: 'block-key', category: 'API_KEY', action: 'BLOCK', enabled: true }])]
    });
    expect(response.body).toMatchObject({ status: 'BLOCKED', decision: 'BLOCK', sanitizedText: null });
    expect(JSON.stringify(response.body)).not.toContain(secret);
  });

  it('applies precedence across multiple findings', async () => {
    const { app } = setup();
    const response = await request(app).post('/api/simulation/run').send({
      message: 'alice@example.test password="SyntheticPassword-321"',
      policies: [temporary([
        emailRule('REDACT'), { ruleId: 'password-block', category: 'PASSWORD', action: 'BLOCK', enabled: true }
      ])]
    });
    expect(response.body).toMatchObject({ decision: 'BLOCK', status: 'BLOCKED' });
    expect(response.body.findings.map(({ category }) => category)).toEqual(['EMAIL', 'PASSWORD']);
  });

  it('ignores disabled policies and disabled rules', async () => {
    const disabledPolicy = await request(setup().app).post('/api/simulation/run').send({
      message: 'alice@example.test', policies: [temporary([emailRule('ALLOW')], false)]
    });
    const disabledRule = await request(setup().app).post('/api/simulation/run').send({
      message: 'alice@example.test', policies: [temporary([emailRule('BLOCK', false)])]
    });
    expect(disabledPolicy.body).toMatchObject({ decision: 'BLOCK', reasonCode: 'POLICY_NOT_CONFIGURED' });
    expect(disabledRule.body).toMatchObject({ decision: 'ALLOW', reasonCode: 'NO_MATCHING_RULE' });
  });

  it('blocks findings when there are no enabled policies', async () => {
    const { app } = setup();
    const response = await request(app).post('/api/simulation/run').send({ message: 'alice@example.test', policies: [] });
    expect(response.body).toMatchObject({ decision: 'BLOCK', reasonCode: 'POLICY_NOT_CONFIGURED' });
  });

  it('reports an unmatched category from the shared Policy Engine default', async () => {
    const detector = { scan: vi.fn(() => ({ findings: [{ category: 'CUSTOM_SECRET', start: 0, end: 6, match: 'custom', detector: 'synthetic', confidence: 0.9 }] })) };
    const { app } = setup({ detector });
    const response = await request(app).post('/api/simulation/run').send({
      message: 'custom', policies: [temporary([emailRule('BLOCK')])]
    });
    expect(response.body).toMatchObject({ decision: 'ALLOW', reasonCode: 'NO_MATCHING_RULE', unmatchedCategories: ['CUSTOM_SECRET'] });
  });

  it('supports selecting saved policies without modifying them', async () => {
    const saved = policy([emailRule('REDACT')]);
    const snapshot = structuredClone(saved);
    const { app, policyStore } = setup({ storedPolicies: [saved] });
    const response = await request(app).post('/api/simulation/run').send({
      message: 'alice@example.test', policyIds: [saved._id]
    });
    expect(response.body.decision).toBe('REDACT');
    expect(saved).toEqual(snapshot);
    expect(policyStore.list).toHaveBeenCalledOnce();
    expect(policyStore.create).not.toHaveBeenCalled();
    expect(policyStore.update).not.toHaveBeenCalled();
    expect(policyStore.remove).not.toHaveBeenCalled();
  });

  it('fails safely when saved policy loading fails', async () => {
    const policyStore = { list: vi.fn(async () => { throw new Error('synthetic database error'); }) };
    const simulation = createSimulationService({ policies: policyStore });
    const response = await request(createApp({ simulation })).post('/api/simulation/run').send({
      message: 'safe prompt', policyIds: ['64b000000000000000000001']
    });
    expect(response.status).toBe(503);
    expect(response.body.error.message).not.toContain('synthetic database error');
  });

  it('rejects empty, malformed, and oversized prompts and invalid policy configuration', async () => {
    const { app } = setup();
    const empty = await request(app).post('/api/simulation/run').send({ message: ' ', policies: [] });
    const malformed = await request(app).post('/api/simulation/run').send({ message: 3, policies: [] });
    const oversized = await request(app).post('/api/simulation/run').send({ message: 'x'.repeat(100_001), policies: [] });
    const invalidPolicy = await request(app).post('/api/simulation/run').send({
      message: 'safe', policies: [temporary([{ ruleId: 'bad', category: 'EMAIL', action: 'MASK', enabled: true }])]
    });
    expect(empty.status).toBe(400);
    expect(malformed.status).toBe(400);
    expect(oversized.status).toBe(413);
    expect(invalidPolicy.status).toBe(400);
  });

  it('fails closed if sanitization fails', async () => {
    const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { app } = setup({ sanitizer: () => { throw new Error('synthetic sanitizer failure'); } });
    const secret = 'alice@example.test';
    const response = await request(app).post('/api/simulation/run').send({
      message: secret, policies: [temporary([emailRule('REDACT')])]
    });
    expect(response.status).toBe(500);
    expect(JSON.stringify(response.body)).not.toContain('synthetic sanitizer failure');
    expect(logError.mock.calls.flat().join(' ')).not.toContain(secret);
  });

  it('never invokes the Mock Provider', async () => {
    const provider = vi.spyOn(mockProvider, 'complete');
    const { app } = setup();
    await request(app).post('/api/simulation/run').send({
      message: 'alice@example.test', policies: [temporary([emailRule('REDACT')])]
    });
    expect(provider).not.toHaveBeenCalled();
  });

  it('does not log or return raw sensitive values', async () => {
    const secret = 'alice@example.test';
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { app } = setup();
    const response = await request(app).post('/api/simulation/run').send({
      message: `Contact ${secret}`, policies: [temporary([emailRule('REDACT')])]
    });
    expect(JSON.stringify(response.body)).not.toContain(secret);
    for (const spy of [log, warn, error]) {
      expect(spy.mock.calls.flat().join(' ')).not.toContain(secret);
    }
  });
});
