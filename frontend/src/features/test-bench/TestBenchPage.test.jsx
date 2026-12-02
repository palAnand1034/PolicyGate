import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import TestBenchPage from './TestBenchPage.jsx';
import { getPolicies, getTestBenchSuite, runTestBench } from '../../services/api.js';

vi.mock('../../services/api.js', () => ({ getPolicies: vi.fn(), getTestBenchSuite: vi.fn(), runTestBench: vi.fn() }));

const savedPolicy = { _id: '64b000000000000000000001', name: 'Prompt guard', enabled: true, rules: [{ category: 'EMAIL' }] };
const suite = { id: 'policygate-core-v1', name: 'PolicyGate Core Security Suite', testCaseCount: 2, testCases: [
  { id: 'safe-1', name: 'Normal prompt', description: 'Routine synthetic request.', group: 'Normal prompts', expectedDecision: 'ALLOW', expectedDetectionCategories: [], expectedReplacementCategories: [] },
  { id: 'email-1', name: 'Email redaction', description: 'Email pattern should be replaced.', group: 'Sensitive data', expectedDecision: 'REDACT', expectedDetectionCategories: ['EMAIL'], expectedReplacementCategories: ['EMAIL'] }
] };

function sampleRun() {
  return {
    suite: { id: suite.id, name: suite.name, testCaseCount: 2 },
    aggregate: { total: 2, passed: 1, failed: 1, errorCount: 0, passRate: 50, byGroup: {} },
    results: [
      { id: 'safe-1', name: 'Normal prompt', description: 'Routine synthetic request.', group: 'Normal prompts', expectedDecision: 'ALLOW', actualDecision: 'ALLOW', status: 'PASSED', explanation: 'No findings.', expectedDetectionCategories: [], actualDetectionCategories: [], expectedReplacementCategories: [], actualReplacementCategories: [], policyBasis: 'SELECTED_POLICIES' },
      { id: 'email-1', name: 'Email redaction', description: 'Email pattern should be replaced.', group: 'Sensitive data', expectedDecision: 'REDACT', actualDecision: 'ALLOW', status: 'FAILED', explanation: 'Expected REDACT; received ALLOW.', expectedDetectionCategories: ['EMAIL'], actualDetectionCategories: ['EMAIL'], expectedReplacementCategories: ['EMAIL'], actualReplacementCategories: [], policyBasis: 'SELECTED_POLICIES' }
    ]
  };
}

describe('Security Test Bench page', () => {
  beforeEach(() => {
    getPolicies.mockResolvedValue([savedPolicy]);
    getTestBenchSuite.mockResolvedValue(suite);
    runTestBench.mockReset();
  });
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('renders the built-in test suite without prompt contents', async () => {
    render(<TestBenchPage />);
    expect(screen.getByRole('heading', { name: 'AI Security Test Bench' })).toBeInTheDocument();
    expect(await screen.findByText('PolicyGate Core Security Suite')).toBeInTheDocument();
    expect(screen.getByText('Routine synthetic request.')).toBeInTheDocument();
    expect(screen.queryByText(/prompt text/i)).not.toBeInTheDocument();
  });

  it('supports selecting saved policies and submits those IDs', async () => {
    runTestBench.mockResolvedValue(sampleRun());
    render(<TestBenchPage />);
    await screen.findByText('Normal prompt');
    const checkbox = await screen.findByRole('checkbox', { name: /Prompt guard/ });
    expect(checkbox).toBeChecked();
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: 'Run Tests' }));
    await waitFor(() => expect(runTestBench).toHaveBeenCalledWith({ policyIds: [] }));
  });

  it('displays aggregate counts, pass rate, and pass/fail comparison', async () => {
    runTestBench.mockResolvedValue(sampleRun());
    render(<TestBenchPage />);
    await screen.findByText('Normal prompt');
    fireEvent.click(await screen.findByRole('button', { name: 'Run Tests' }));
    expect(await screen.findByText('50%')).toBeInTheDocument();
    expect(screen.getAllByText('PASSED').length).toBeGreaterThan(0);
    expect(screen.getAllByText('FAILED').length).toBeGreaterThan(0);
    expect(screen.getByText('Expected REDACT; received ALLOW.')).toBeInTheDocument();
  });

  it('runs temporary policy configuration without saving', async () => {
    runTestBench.mockResolvedValue(sampleRun());
    render(<TestBenchPage />);
    await screen.findByText('Normal prompt');
    fireEvent.click(screen.getByRole('button', { name: 'Temporary policies' }));
    fireEvent.change(screen.getByLabelText('EMAIL temporary action'), { target: { value: 'BLOCK' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Run Tests' }));
    await waitFor(() => expect(runTestBench).toHaveBeenCalledWith({
      policies: [{ name: 'Test Bench temporary policy', enabled: true, rules: [
        { ruleId: 'test-bench-rule-1', category: 'EMAIL', action: 'BLOCK', enabled: true },
        { ruleId: 'test-bench-rule-2', category: 'PHONE', action: 'REDACT', enabled: true },
        { ruleId: 'test-bench-rule-3', category: 'API_KEY', action: 'BLOCK', enabled: true },
        { ruleId: 'test-bench-rule-4', category: 'PASSWORD', action: 'BLOCK', enabled: true }
      ] }]
    }));
  });

  it('shows safe run-level errors', async () => {
    runTestBench.mockRejectedValue(new Error('The test suite could not be run.'));
    render(<TestBenchPage />);
    await screen.findByText('Normal prompt');
    fireEvent.click(await screen.findByRole('button', { name: 'Run Tests' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The test suite could not be run.');
  });

  it('shows per-case errors without exposing test prompt or sensitive values', async () => {
    runTestBench.mockResolvedValue({ ...sampleRun(), results: [{
      ...sampleRun().results[1], status: 'ERROR', actualDecision: null, errorCode: 'SIMULATION_ENGINE_FAILED',
      explanation: 'This test case could not be safely evaluated.'
    }] });
    render(<TestBenchPage />);
    await screen.findByText('Normal prompt');
    fireEvent.click(await screen.findByRole('button', { name: 'Run Tests' }));
    expect(await screen.findByText(/Could not evaluate this case/)).toBeInTheDocument();
    expect(document.querySelector('.bench-results').textContent).not.toContain('qa.person@example.test');
    expect(document.querySelector('.bench-results').textContent).not.toContain('sk-test-1234567890abcdef');
  });
});
