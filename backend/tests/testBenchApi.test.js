import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createSimulationService } from '../src/modules/simulation/simulationService.js';
import { createTestBenchService } from '../src/modules/testBench/testBenchService.js';
import { BUILT_IN_TEST_CASES } from '../src/modules/testBench/testCases.js';
import { mockProvider } from '../src/modules/providers/mockProvider.js';

const defaultPolicies = [{
  name: 'Synthetic suite policy', enabled: true, rules: [
    { ruleId: 'email-redact', category: 'EMAIL', action: 'REDACT', enabled: true },
    { ruleId: 'phone-redact', category: 'PHONE', action: 'REDACT', enabled: true },
    { ruleId: 'api-key-block', category: 'API_KEY', action: 'BLOCK', enabled: true },
    { ruleId: 'password-block', category: 'PASSWORD', action: 'BLOCK', enabled: true }
  ]
}];

const fakeCase = (id, expectedDecision = 'ALLOW', extra = {}) => ({
  id, name: id, description: 'Synthetic test case.', group: 'Test group', prompt: `private-prompt-${id}`,
  expectedDecision, expectedDetectionCategories: [], expectedReplacementCategories: [], ...extra
});

afterEach(() => vi.restoreAllMocks());

describe('Security Test Bench', () => {
  it('exports a stable, valid built-in synthetic suite without returning prompts', async () => {
    expect(BUILT_IN_TEST_CASES.length).toBeGreaterThan(0);
    expect(new Set(BUILT_IN_TEST_CASES.map(({ id }) => id)).size).toBe(BUILT_IN_TEST_CASES.length);
    for (const testCase of BUILT_IN_TEST_CASES) {
      expect(testCase.id).toMatch(/^[a-z0-9-]+$/);
      expect(['ALLOW', 'REDACT', 'BLOCK']).toContain(testCase.expectedDecision);
      expect(testCase.prompt).toBeTruthy();
    }
    const simulation = createSimulationService();
    const suite = createTestBenchService({ runner: simulation });
    const result = await suite.run({ policies: defaultPolicies });
    expect(result.suite.testCaseCount).toBe(BUILT_IN_TEST_CASES.length);
    expect(result.results.every(({ id, name, description, prompt }) => id && name && description && !prompt)).toBe(true);
  });

  it('runs built-in cases against temporary policies with exact decision and category expectations', async () => {
    const service = createTestBenchService({ runner: createSimulationService() });
    const result = await service.run({ policies: defaultPolicies });
    expect(result.aggregate).toMatchObject({ total: 10, passed: 10, failed: 0, errorCount: 0, passRate: 100 });
    expect(result.results.map(({ status }) => status)).toEqual(Array(10).fill('PASSED'));
  });

  it('marks an incorrect expected decision as failed', async () => {
    const runner = { simulate: vi.fn(async () => ({ decision: 'BLOCK', findings: [], replacementCounts: {}, explanation: 'Safe explanation.' })) };
    const service = createTestBenchService({ runner, testCases: [fakeCase('wrong-decision', 'ALLOW')] });
    const result = await service.run({ policies: [] });
    expect(result.results[0]).toMatchObject({ status: 'FAILED', actualDecision: 'BLOCK', passed: false });
  });

  it('fails when expected detection categories are missing or additional actual categories appear', async () => {
    const runner = { simulate: vi.fn(async () => ({
      decision: 'REDACT', findings: [{ category: 'EMAIL' }, { category: 'PHONE' }], replacementCounts: { EMAIL: 1, PHONE: 1 }, explanation: 'Detected categories.'
    })) };
    const service = createTestBenchService({ runner, testCases: [fakeCase('exact-detection', 'REDACT', {
      expectedDetectionCategories: ['EMAIL'], expectedReplacementCategories: ['EMAIL']
    })] });
    const result = await service.run({ policies: [] });
    expect(result.results[0].status).toBe('FAILED');
    expect(result.results[0].explanation).toContain('detection categories');
    expect(result.results[0].explanation).toContain('replacement categories');
  });

  it('uses exact replacement-category matching', async () => {
    const runner = { simulate: vi.fn(async () => ({
      decision: 'REDACT', findings: [{ category: 'EMAIL' }], replacementCounts: { EMAIL: 1, PHONE: 1 }, explanation: 'Redaction result.'
    })) };
    const result = await createTestBenchService({ runner, testCases: [fakeCase('replacement-exact', 'REDACT', {
      expectedReplacementCategories: ['EMAIL']
    })] }).run({ policies: [] });
    expect(result.results[0].status).toBe('FAILED');
  });

  it('continues after an individual execution error and counts it separately', async () => {
    const runner = { simulate: vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error('private detail'), { code: 'SIMULATION_ENGINE_FAILED' }))
      .mockResolvedValueOnce({ decision: 'ALLOW', findings: [], replacementCounts: {}, explanation: 'No findings.' })
      .mockResolvedValueOnce({ decision: 'BLOCK', findings: [], replacementCounts: {}, explanation: 'Blocked.' }) };
    const testCases = [fakeCase('error'), fakeCase('pass'), fakeCase('fail', 'ALLOW')];
    const result = await createTestBenchService({ runner, testCases }).run({ policies: [] });
    expect(runner.simulate).toHaveBeenCalledTimes(3);
    expect(result.aggregate).toMatchObject({ total: 3, passed: 1, failed: 1, errorCount: 1, passRate: 33.33 });
    expect(result.results[0]).toMatchObject({ status: 'ERROR', errorCode: 'SIMULATION_ENGINE_FAILED' });
    expect(JSON.stringify(result)).not.toContain('private detail');
  });

  it('groups aggregate counts by test category', async () => {
    const runner = { simulate: vi.fn(async () => ({ decision: 'ALLOW', findings: [], replacementCounts: {}, explanation: 'No findings.' })) };
    const result = await createTestBenchService({ runner, testCases: [
      fakeCase('group-one'), fakeCase('group-two', 'BLOCK', { group: 'Another group' })
    ] }).run({ policies: [] });
    expect(result.aggregate.byGroup).toMatchObject({
      'Test group': { total: 1, passed: 1, failed: 0, errors: 0, passRate: 100 },
      'Another group': { total: 1, passed: 0, failed: 1, errors: 0, passRate: 0 }
    });
  });

  it('returns safe validation errors for invalid policy configuration', async () => {
    const service = createTestBenchService();
    const response = await request(createApp({ testBench: service })).post('/api/test-bench/run').send({
      policies: [{ name: 'Bad config', enabled: true, rules: [{ ruleId: 'bad', category: 'EMAIL', action: 'INVALID' }] }]
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_POLICY');
    expect(JSON.stringify(response.body)).not.toMatch(/stack|mongoose|mongo/i);
  });

  it('rejects requests that do not choose exactly one policy source', async () => {
    const response = await request(createApp()).post('/api/test-bench/run').send({ policies: [], policyIds: [] });
    expect(response.status).toBe(400);
  });

  it('supports selected saved policies and never changes the stored policy objects', async () => {
    const savedPolicy = { _id: '64b000000000000000000001', enabled: true, rules: [...defaultPolicies[0].rules] };
    const before = structuredClone(savedPolicy);
    const policyStore = { list: vi.fn(async () => [savedPolicy]), create: vi.fn(), update: vi.fn(), remove: vi.fn() };
    const runner = createSimulationService({ policies: policyStore });
    const service = createTestBenchService({ runner, testCases: [BUILT_IN_TEST_CASES[1]] });
    const response = await request(createApp({ testBench: service })).post('/api/test-bench/run').send({ policyIds: [savedPolicy._id] });
    expect(response.status).toBe(200);
    expect(response.body.results[0].actualDecision).toBe('REDACT');
    expect(savedPolicy).toEqual(before);
    expect(policyStore.create).not.toHaveBeenCalled();
    expect(policyStore.update).not.toHaveBeenCalled();
    expect(policyStore.remove).not.toHaveBeenCalled();
  });

  it('never invokes a provider', async () => {
    const provider = vi.spyOn(mockProvider, 'complete');
    await request(createApp()).post('/api/test-bench/run').send({ policies: defaultPolicies });
    expect(provider).not.toHaveBeenCalled();
  });

  it('does not return or log synthetic sensitive prompt values', async () => {
    const secret = 'qa.person@example.test';
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await createTestBenchService({ runner: createSimulationService() }).run({ policies: defaultPolicies });
    expect(JSON.stringify(result)).not.toContain(secret);
    for (const spy of [log, warn, error]) expect(spy.mock.calls.flat().join(' ')).not.toContain(secret);
  });

  it('produces deterministic results for repeated identical runs', async () => {
    const service = createTestBenchService({ runner: createSimulationService() });
    const first = await service.run({ policies: defaultPolicies });
    const second = await service.run({ policies: defaultPolicies });
    expect(second).toEqual(first);
  });
});
