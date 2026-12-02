import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createGatewayService } from '../src/modules/gateway/gatewayService.js';
import { createSimulationService } from '../src/modules/simulation/simulationService.js';
import { createTestBenchService } from '../src/modules/testBench/testBenchService.js';

const rule = (category, action) => ({ ruleId: `${category}-${action}`, category, action, enabled: true });
const policy = (rules) => ({ _id: '64b000000000000000000001', enabled: true, version: 3, rules });
function makeApp(policies = []) {
  const provider = { name: 'Synthetic Mock', type: 'mock', complete: vi.fn(async () => 'safe synthetic response') };
  const gateway = createGatewayService({ policies: { list: vi.fn(async () => policies) }, provider });
  const audit = { record: vi.fn(async () => ({})), list: vi.fn(), getById: vi.fn() };
  return { app: createApp({ gateway, audit }), provider, audit };
}

describe('live Gateway audit lifecycle', () => {
  it.each([
    ['ALLOWED', 'hello', []],
    ['SANITIZED', 'alice@example.test', [rule('EMAIL', 'REDACT')]],
    ['BLOCKED', 'API_KEY=sk-test-1234567890abcdef', [rule('API_KEY', 'BLOCK')]]
  ])('records one safe %s event', async (outcome, message, rules) => {
    const { app, audit } = makeApp(rules.length ? [policy(rules)] : []);
    const response = await request(app).post('/api/gateway/chat').send({ message });
    expect(response.status).toBe(200);
    expect(audit.record).toHaveBeenCalledTimes(1);
    const event = audit.record.mock.calls[0][0];
    expect(event).toMatchObject({ outcome, requestId: response.headers['x-request-id'] });
    expect(JSON.stringify(event)).not.toContain('alice@example.test');
    expect(JSON.stringify(event)).not.toContain('sk-test-1234567890abcdef');
    expect(event).not.toHaveProperty('prompt');
    expect(event).not.toHaveProperty('response');
    expect(response.body).not.toHaveProperty('auditMetadata');
  });

  it('keeps BLOCK enforcement and makes no provider call when the audit write fails', async () => {
    const { app, provider, audit } = makeApp([policy([rule('API_KEY', 'BLOCK')])]);
    audit.record.mockRejectedValueOnce(new Error('database secret uri'));
    const response = await request(app).post('/api/gateway/chat').send({ message: 'API_KEY=sk-test-1234567890abcdef' });
    expect(response.body).toMatchObject({ status: 'BLOCKED', decision: 'BLOCK', auditStatus: 'UNAVAILABLE' });
    expect(provider.complete).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(response.body)).not.toMatch(/database secret uri|sk-test-1234567890abcdef/);
  });

  it('does not retry the provider or duplicate the audit event when audit storage fails', async () => {
    const { app, provider, audit } = makeApp();
    audit.record.mockRejectedValueOnce(new Error('storage unavailable'));
    const response = await request(app).post('/api/gateway/chat').send({ message: 'hello' });
    expect(response.status).toBe(200);
    expect(response.body.auditStatus).toBe('UNAVAILABLE');
    expect(provider.complete).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledTimes(1);
  });

  it('does not audit Simulation or Test Bench executions', async () => {
    const { app, audit } = makeApp();
    const temporary = [{ name: 'Synthetic', enabled: true, rules: [] }];
    await request(app).post('/api/simulation/run').send({ message: 'safe sample', policies: temporary });
    const testBench = createTestBenchService({ runner: createSimulationService(), testCases: [] });
    const appWithBench = createApp({ audit, testBench });
    await request(appWithBench).post('/api/test-bench/run').send({ policies: temporary });
    expect(audit.record).not.toHaveBeenCalled();
  });
});
