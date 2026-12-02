import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import SimulationPage from './SimulationPage.jsx';
import { getPolicies, runSimulation } from '../../services/api.js';

vi.mock('../../services/api.js', () => ({ getPolicies: vi.fn(), runSimulation: vi.fn() }));

const samplePolicy = {
  _id: '64b000000000000000000001', name: 'Prompt guard', enabled: true,
  rules: [{ ruleId: 'email-redact', category: 'EMAIL', action: 'REDACT', enabled: true }]
};

describe('Simulation page', () => {
  beforeEach(() => {
    getPolicies.mockResolvedValue([samplePolicy]);
    runSimulation.mockReset();
  });
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('renders simulation controls and loads selectable saved policies', async () => {
    render(<SimulationPage />);
    expect(screen.getByRole('heading', { name: 'Policy Simulation' })).toBeInTheDocument();
    expect(await screen.findByText('Prompt guard')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run Simulation' })).toBeDisabled();
  });

  it('accepts prompt text and sends the selected saved policies when run', async () => {
    runSimulation.mockResolvedValue({ simulation: true, status: 'ALLOWED', decision: 'ALLOW', reasonCode: 'NO_FINDINGS', explanation: 'No findings.', findings: [], matchedRules: [], unmatchedCategories: [], sanitizedText: null });
    render(<SimulationPage />);
    const prompt = await screen.findByLabelText('Prompt text');
    fireEvent.change(prompt, { target: { value: 'A synthetic safe prompt' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    await waitFor(() => expect(runSimulation).toHaveBeenCalledWith({ message: 'A synthetic safe prompt', policyIds: [samplePolicy._id] }));
    expect(await screen.findByRole('heading', { name: 'ALLOW' })).toBeInTheDocument();
  });

  it.each([
    ['ALLOW', { status: 'ALLOWED', sanitizedText: null }],
    ['REDACT', { status: 'SANITIZED', sanitizedText: 'Contact [EMAIL_001]', replacementsApplied: true, replacementCounts: { EMAIL: 1 }, placeholders: [{ category: 'EMAIL', placeholder: '[EMAIL_001]', occurrences: 1 }] }],
    ['BLOCK', { status: 'BLOCKED', sanitizedText: null }]
  ])('displays the %s state', async (decision, extra) => {
    runSimulation.mockResolvedValue({
      simulation: true, decision, reasonCode: `RULE_${decision}`, explanation: `Synthetic ${decision} result.`,
      findings: [{ category: 'EMAIL', start: 8, end: 25, detector: 'email', confidence: 1 }],
      matchedRules: [{ category: 'EMAIL', action: decision, policyId: 'p1', ruleId: 'r1' }],
      unmatchedCategories: [], replacementsApplied: false, replacementCounts: {}, placeholders: [], ...extra
    });
    render(<SimulationPage />);
    fireEvent.change(await screen.findByLabelText('Prompt text'), { target: { value: 'Contact alice@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    expect(await screen.findByRole('heading', { name: decision })).toBeInTheDocument();
    expect(screen.getAllByText('EMAIL').length).toBeGreaterThan(0);
    if (decision === 'BLOCK') expect(screen.getByText('This prompt would be blocked.')).toBeInTheDocument();
    if (decision === 'REDACT') expect(screen.getByText('Contact [EMAIL_001]')).toBeInTheDocument();
  });

  it('allows configuring temporary rules and submits them without saving', async () => {
    runSimulation.mockResolvedValue({ simulation: true, decision: 'ALLOW', status: 'ALLOWED', reasonCode: 'NO_FINDINGS', explanation: 'No findings.', findings: [], matchedRules: [], unmatchedCategories: [], sanitizedText: null });
    render(<SimulationPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Temporary policies' }));
    fireEvent.change(screen.getByLabelText('Temporary policy name'), { target: { value: 'One-time preview' } });
    fireEvent.change(screen.getByLabelText('Rule 1 action'), { target: { value: 'BLOCK' } });
    fireEvent.change(screen.getByLabelText('Prompt text'), { target: { value: 'Synthetic prompt' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    await waitFor(() => expect(runSimulation).toHaveBeenCalledWith({
      message: 'Synthetic prompt', policies: [{ name: 'One-time preview', enabled: true, rules: [
        { ruleId: 'temporary-rule-1', category: 'EMAIL', action: 'BLOCK', enabled: true },
        { ruleId: 'temporary-rule-2', category: 'API_KEY', action: 'BLOCK', enabled: true }
      ] }]
    }));
  });

  it('shows simulation errors without rendering sensitive matched values', async () => {
    runSimulation.mockRejectedValue(new Error('Simulation could not be completed.'));
    render(<SimulationPage />);
    fireEvent.change(await screen.findByLabelText('Prompt text'), { target: { value: 'alice@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Simulation could not be completed.');
    expect(document.querySelector('.simulation-results').textContent).not.toContain('alice@example.test');
  });

  it('does not render raw finding match properties from an API result', async () => {
    runSimulation.mockResolvedValue({
      simulation: true, decision: 'REDACT', status: 'SANITIZED', reasonCode: 'RULE_REDACT', explanation: 'Redacted.',
      findings: [{ category: 'EMAIL', start: 0, end: 17, detector: 'email', confidence: 1, match: 'alice@example.test' }],
      matchedRules: [], unmatchedCategories: [], sanitizedText: 'Contact [EMAIL_001]', replacementsApplied: true,
      replacementCounts: { EMAIL: 1 }, placeholders: [{ category: 'EMAIL', placeholder: '[EMAIL_001]', occurrences: 1 }]
    });
    render(<SimulationPage />);
    fireEvent.change(await screen.findByLabelText('Prompt text'), { target: { value: 'alice@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    await screen.findByRole('heading', { name: 'REDACT' });
    expect(document.querySelector('.simulation-results').textContent).not.toContain('alice@example.test');
  });

  it('explains when the backend suppresses a preview to protect remaining sensitive findings', async () => {
    runSimulation.mockResolvedValue({
      simulation: true, decision: 'REDACT', status: 'SANITIZED', reasonCode: 'RULE_REDACT', explanation: 'Redacted.',
      findings: [{ category: 'EMAIL', start: 0, end: 18, detector: 'email', confidence: 1 }],
      matchedRules: [], unmatchedCategories: ['PHONE'], sanitizedText: null, previewOmitted: true,
      replacementsApplied: true, replacementCounts: { EMAIL: 1 }, placeholders: [{ category: 'EMAIL', placeholder: '[EMAIL_001]', occurrences: 1 }]
    });
    render(<SimulationPage />);
    fireEvent.change(await screen.findByLabelText('Prompt text'), { target: { value: 'alice@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Preview hidden');
    expect(document.querySelector('.simulation-results').textContent).not.toContain('alice@example.test');
  });
});
