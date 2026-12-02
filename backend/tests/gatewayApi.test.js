import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createMockProvider } from '../src/modules/providers/mockProvider.js';
import { createGatewayService } from '../src/modules/gateway/gatewayService.js';

const makeRule = (category, action, enabled = true) => ({ ruleId: `${category.toLowerCase()}-${action.toLowerCase()}`, category, action, enabled });
const makePolicy = (rules, enabled = true) => ({ _id: 'synthetic-policy-id', enabled, rules });

function setup({ policies = [], providerFailure = false, detector, sanitizer, evaluator } = {}) {
  const adapter = createMockProvider();
  const provider = {
    name: adapter.name,
    type: adapter.type,
    complete: vi.fn(async (input) => {
      if (providerFailure) throw new Error('synthetic provider failure');
      return adapter.complete(input);
    })
  };
  const policyService = { list: vi.fn(async () => policies) };
  const gateway = createGatewayService({ policies: policyService, detector, sanitizer, evaluator, provider });
  return { app: createApp({ gateway }), provider, policyService };
}

describe('POST /api/gateway/chat', () => {
  it('sends a clean prompt unchanged to the mock provider', async () => {
    const { app, provider } = setup();
    const message = 'Hello, what is the weather like?';
    const response = await request(app).post('/api/gateway/chat').send({ message });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ALLOWED', decision: 'ALLOW', provider: { type: 'mock' } });
    expect(provider.complete).toHaveBeenCalledExactlyOnceWith({ prompt: message });
  });

  it('sends an email placeholder, not the original email, after REDACT', async () => {
    const { app, provider } = setup({ policies: [makePolicy([makeRule('EMAIL', 'REDACT')])] });
    const email = 'alice@example.test';
    const response = await request(app).post('/api/gateway/chat').send({ message: `Contact ${email} please.` });
    expect(response.status).toBe(200);
    expect(provider.complete).toHaveBeenCalledExactlyOnceWith({ prompt: 'Contact [EMAIL_001] please.' });
    expect(JSON.stringify(response.body)).not.toContain(email);
    expect(response.body).toMatchObject({ status: 'SANITIZED', replacementsApplied: true, replacementCounts: { EMAIL: 1 } });
  });

  it('sends a phone placeholder to the provider', async () => {
    const { app, provider } = setup({ policies: [makePolicy([makeRule('PHONE', 'REDACT')])] });
    const phone = '+91 98765 43210';
    const response = await request(app).post('/api/gateway/chat').send({ message: `Call me at ${phone}` });
    expect(response.status).toBe(200);
    expect(provider.complete).toHaveBeenCalledExactlyOnceWith({ prompt: 'Call me at [PHONE_001]' });
    expect(JSON.stringify(response.body)).not.toContain(phone);
  });

  it.each([
    ['API_KEY', 'sk-test-1234567890abcdef'],
    ['PASSWORD', 'SyntheticPassword-321']
  ])('does not invoke provider for a blocked %s', async (category, value) => {
    const { app, provider } = setup({ policies: [makePolicy([makeRule(category, 'BLOCK')])] });
    const response = await request(app).post('/api/gateway/chat').send({ message: `${category}=${value}` });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'BLOCKED', decision: 'BLOCK' });
    expect(response.body).not.toHaveProperty('provider');
    expect(response.body).not.toHaveProperty('response');
    expect(JSON.stringify(response.body)).not.toContain(value);
    expect(provider.complete).not.toHaveBeenCalled();
  });

  it('applies precedence across multiple findings and blocks before provider invocation', async () => {
    const { app, provider } = setup({ policies: [makePolicy([
      makeRule('EMAIL', 'REDACT'), makeRule('PASSWORD', 'BLOCK')
    ])] });
    const response = await request(app).post('/api/gateway/chat').send({
      message: 'email alice@example.test password="SyntheticPassword-321"'
    });
    expect(response.body.decision).toBe('BLOCK');
    expect(provider.complete).not.toHaveBeenCalled();
  });

  it('ignores disabled policies, resulting in fail-closed block for detected findings', async () => {
    const { app, provider } = setup({ policies: [makePolicy([makeRule('EMAIL', 'ALLOW')], false)] });
    const response = await request(app).post('/api/gateway/chat').send({ message: 'alice@example.test' });
    expect(response.body).toMatchObject({ status: 'BLOCKED', reasonCode: 'POLICY_NOT_CONFIGURED' });
    expect(provider.complete).not.toHaveBeenCalled();
  });

  it('ignores disabled rules and applies the policy engine no-match default', async () => {
    const { app, provider } = setup({ policies: [makePolicy([makeRule('EMAIL', 'BLOCK', false)])] });
    const message = 'alice@example.test';
    const response = await request(app).post('/api/gateway/chat').send({ message });
    expect(response.body).toMatchObject({ status: 'ALLOWED', reasonCode: 'NO_MATCHING_RULE', unmatchedCategories: ['EMAIL'] });
    expect(provider.complete).toHaveBeenCalledExactlyOnceWith({ prompt: message });
  });

  it('blocks findings when no policies are configured', async () => {
    const { app, provider } = setup();
    const response = await request(app).post('/api/gateway/chat').send({ message: 'alice@example.test' });
    expect(response.body).toMatchObject({ status: 'BLOCKED', reasonCode: 'POLICY_NOT_CONFIGURED' });
    expect(provider.complete).not.toHaveBeenCalled();
  });

  it('allows an unmatched detector category according to the policy engine default', async () => {
    const detector = { scan: vi.fn(() => ({ findings: [{
      category: 'CUSTOM_SECRET', start: 0, end: 6, match: 'custom', detector: 'synthetic', confidence: 1
    }] })) };
    const { app, provider } = setup({ policies: [makePolicy([makeRule('EMAIL', 'BLOCK')])], detector });
    const response = await request(app).post('/api/gateway/chat').send({ message: 'custom' });
    expect(response.body).toMatchObject({ status: 'ALLOWED', reasonCode: 'NO_MATCHING_RULE', unmatchedCategories: ['CUSTOM_SECRET'] });
    expect(provider.complete).toHaveBeenCalledExactlyOnceWith({ prompt: 'custom' });
  });

  it('fails closed when policy loading fails', async () => {
    const policyService = { list: vi.fn(async () => { throw new Error('database unavailable'); }) };
    const provider = { name: 'Mock', type: 'mock', complete: vi.fn() };
    const gateway = createGatewayService({ policies: policyService, provider });
    const response = await request(createApp({ gateway })).post('/api/gateway/chat').send({ message: 'safe prompt' });
    expect(response.status).toBe(503);
    expect(response.body.error.message).not.toContain('database unavailable');
    expect(provider.complete).not.toHaveBeenCalled();
  });

  it('fails closed if sanitization throws', async () => {
    const { app, provider } = setup({
      policies: [makePolicy([makeRule('EMAIL', 'REDACT')])],
      sanitizer: () => { throw new Error('synthetic sanitizer failure'); }
    });
    const response = await request(app).post('/api/gateway/chat').send({ message: 'alice@example.test' });
    expect(response.status).toBe(503);
    expect(provider.complete).not.toHaveBeenCalled();
  });

  it('fails closed if sanitization returns an unexpected or unchanged prompt', async () => {
    const { app, provider } = setup({
      policies: [makePolicy([makeRule('EMAIL', 'REDACT')])],
      sanitizer: ({ text }) => ({ status: 'SANITIZED', sanitizedText: text, replacementsApplied: true, replacementCounts: {}, placeholders: [] })
    });
    const response = await request(app).post('/api/gateway/chat').send({ message: 'alice@example.test' });
    expect(response.status).toBe(503);
    expect(provider.complete).not.toHaveBeenCalled();
  });

  it('fails closed if policy evaluation fails', async () => {
    const { app, provider } = setup({ evaluator: () => { throw new Error('synthetic evaluator failure'); } });
    const response = await request(app).post('/api/gateway/chat').send({ message: 'safe prompt' });
    expect(response.status).toBe(503);
    expect(provider.complete).not.toHaveBeenCalled();
  });

  it('rejects malformed, empty, and oversized requests before loading policies', async () => {
    const { app, provider, policyService } = setup();
    const malformed = await request(app).post('/api/gateway/chat').send({ message: 123 });
    const empty = await request(app).post('/api/gateway/chat').send({ message: '  ' });
    const extra = await request(app).post('/api/gateway/chat').send({ message: 'hello', system: 'extra' });
    const large = await request(app).post('/api/gateway/chat').send({ message: 'x'.repeat(100_001) });
    expect(malformed.status).toBe(400);
    expect(empty.status).toBe(400);
    expect(extra.status).toBe(400);
    expect(large.status).toBe(413);
    expect(policyService.list).not.toHaveBeenCalled();
    expect(provider.complete).not.toHaveBeenCalled();
  });

  it('handles provider failures without exposing internals or prompt content', async () => {
    const { app, provider } = setup({ providerFailure: true });
    const response = await request(app).post('/api/gateway/chat').send({ message: 'synthetic safe prompt' });
    expect(response.status).toBe(502);
    expect(JSON.stringify(response.body)).not.toMatch(/alice@example\.test|synthetic provider failure/i);
    expect(provider.complete).toHaveBeenCalledOnce();
  });

  it('sends only the approved prompt field to the provider and omits matches from the response', async () => {
    const { app, provider } = setup({ policies: [makePolicy([makeRule('EMAIL', 'REDACT')])] });
    const email = 'alice@example.test';
    const response = await request(app).post('/api/gateway/chat').send({ message: `Contact ${email}` });
    const providerInput = provider.complete.mock.calls[0][0];
    expect(Object.keys(providerInput)).toEqual(['prompt']);
    expect(providerInput.prompt).toBe('Contact [EMAIL_001]');
    expect(JSON.stringify(response.body)).not.toContain(email);
    expect(response.body.response.text).toContain('Synthetic mock response');
  });

  it('does not modify the original request value', async () => {
    const { app, provider } = setup({ policies: [makePolicy([makeRule('EMAIL', 'REDACT')])] });
    const originalMessage = 'Contact alice@example.test';
    const input = { message: originalMessage };
    await request(app).post('/api/gateway/chat').send(input);
    expect(input.message).toBe(originalMessage);
    expect(provider.complete.mock.calls[0][0].prompt).not.toBe(originalMessage);
  });
});
