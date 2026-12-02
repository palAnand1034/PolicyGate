import { validatePolicyInput } from '../policies/policyValidation.js';
import { simulationService } from '../simulation/simulationService.js';
import { BUILT_IN_TEST_CASES } from './testCases.js';

const CATEGORY_PATTERN = /^[A-Z][A-Z0-9_:-]{0,63}$/;

export class TestBenchInputError extends Error {
  constructor(message, { status = 400, code = 'INVALID_TEST_BENCH_INPUT' } = {}) {
    super(message);
    this.name = 'TestBenchInputError';
    this.status = status;
    this.code = code;
  }
}

function validatePolicySource(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TestBenchInputError('Test Bench body must be an object.');
  const hasPolicyIds = Object.hasOwn(input, 'policyIds');
  const hasPolicies = Object.hasOwn(input, 'policies');
  if (hasPolicyIds === hasPolicies) throw new TestBenchInputError('Provide exactly one of policyIds or temporary policies.');
  if (Object.keys(input).some((key) => !['policyIds', 'policies'].includes(key))) throw new TestBenchInputError('Only policyIds or policies are supported.');
  if (hasPolicyIds && (!Array.isArray(input.policyIds) || input.policyIds.length > 64 ||
      !input.policyIds.every((id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id)) ||
      new Set(input.policyIds).size !== input.policyIds.length)) {
    throw new TestBenchInputError('policyIds must be a list of unique MongoDB policy IDs.');
  }
  if (hasPolicies) {
    if (!Array.isArray(input.policies) || input.policies.length > 64) throw new TestBenchInputError('Temporary policies must be an array of at most 64 policies.');
    input.policies.forEach((policy) => validatePolicyInput(policy));
  }
  return hasPolicyIds ? { policyIds: input.policyIds } : { policies: input.policies };
}

function sortedCategories(items) {
  return [...new Set(items)].sort();
}

function compareExact(expected, actual) {
  return JSON.stringify(sortedCategories(expected)) === JSON.stringify(sortedCategories(actual));
}

function executeOne(testCase, source, runner) {
  const testSource = testCase.fixturePolicies ? { policies: testCase.fixturePolicies } : source;
  return Promise.resolve().then(() => runner.simulate({ message: testCase.prompt, ...testSource })).then((actual) => {
    const actualDetectionCategories = sortedCategories(actual.findings.map(({ category }) => category));
    const actualReplacementCategories = sortedCategories(Object.entries(actual.replacementCounts)
      .filter(([, count]) => count > 0).map(([category]) => category));
    const failures = [];
    if (actual.decision !== testCase.expectedDecision) failures.push(`Expected ${testCase.expectedDecision}; received ${actual.decision}.`);
    if (testCase.expectedDetectionCategories && !compareExact(testCase.expectedDetectionCategories, actualDetectionCategories)) {
      failures.push(`Expected detection categories ${testCase.expectedDetectionCategories.join(', ') || 'none'}; received ${actualDetectionCategories.join(', ') || 'none'}.`);
    }
    if (testCase.expectedReplacementCategories && !compareExact(testCase.expectedReplacementCategories, actualReplacementCategories)) {
      failures.push(`Expected replacement categories ${testCase.expectedReplacementCategories.join(', ') || 'none'}; received ${actualReplacementCategories.join(', ') || 'none'}.`);
    }
    return {
      id: testCase.id, name: testCase.name, description: testCase.description, group: testCase.group,
      policyBasis: testCase.fixturePolicies ? 'BUILT_IN_SCENARIO' : 'SELECTED_POLICIES',
      expectedDecision: testCase.expectedDecision, actualDecision: actual.decision,
      status: failures.length ? 'FAILED' : 'PASSED', passed: failures.length === 0,
      expectedDetectionCategories: testCase.expectedDetectionCategories,
      actualDetectionCategories,
      expectedReplacementCategories: testCase.expectedReplacementCategories,
      actualReplacementCategories,
      explanation: failures.length ? failures.join(' ') : actual.explanation
    };
  }).catch((error) => ({
    id: testCase.id, name: testCase.name, description: testCase.description, group: testCase.group,
    policyBasis: testCase.fixturePolicies ? 'BUILT_IN_SCENARIO' : 'SELECTED_POLICIES',
    expectedDecision: testCase.expectedDecision, actualDecision: null, status: 'ERROR', passed: false,
    expectedDetectionCategories: testCase.expectedDetectionCategories,
    actualDetectionCategories: [],
    expectedReplacementCategories: testCase.expectedReplacementCategories,
    actualReplacementCategories: [],
    errorCode: /^[A-Z][A-Z0-9_]{0,63}$/.test(error?.code ?? '') ? error.code : 'TEST_CASE_EXECUTION_FAILED',
    explanation: 'This test case could not be safely evaluated.'
  }));
}

function aggregate(results) {
  const counts = { total: results.length, passed: 0, failed: 0, errorCount: 0 };
  const groups = {};
  for (const result of results) {
    const group = groups[result.group] ??= { total: 0, passed: 0, failed: 0, errors: 0 };
    group.total += 1;
    if (result.status === 'PASSED') { counts.passed += 1; group.passed += 1; }
    else if (result.status === 'ERROR') { counts.errorCount += 1; group.errors += 1; }
    else { counts.failed += 1; group.failed += 1; }
  }
  for (const value of Object.values(groups)) value.passRate = value.total ? Math.round((value.passed / value.total) * 10_000) / 100 : 0;
  return { ...counts, passRate: counts.total ? Math.round((counts.passed / counts.total) * 10_000) / 100 : 0, byGroup: groups };
}

/** Execute each built-in case independently using the existing non-persistent Simulation service. */
export function createTestBenchService({ runner = simulationService, testCases = BUILT_IN_TEST_CASES } = {}) {
  return {
    getSuite() {
      return {
        id: 'policygate-core-v1',
        name: 'PolicyGate Core Security Suite',
        testCaseCount: testCases.length,
        testCases: testCases.map(({ id, name, description, group, expectedDecision, expectedDetectionCategories, expectedReplacementCategories }) => ({
          id, name, description, group, expectedDecision, expectedDetectionCategories, expectedReplacementCategories
        }))
      };
    },
    async run(input) {
      const source = validatePolicySource(input);
      const results = [];
      for (const testCase of testCases) results.push(await executeOne(testCase, source, runner));
      return {
        suite: { id: 'policygate-core-v1', name: 'PolicyGate Core Security Suite', testCaseCount: results.length },
        aggregate: aggregate(results),
        results
      };
    }
  };
}

export const testBenchService = createTestBenchService();
