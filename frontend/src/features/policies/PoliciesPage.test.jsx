import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import PoliciesPage from './PoliciesPage.jsx';

const api = vi.hoisted(() => ({
  getPolicies: vi.fn(), createPolicy: vi.fn(), updatePolicy: vi.fn(),
  setPolicyEnabled: vi.fn(), deletePolicy: vi.fn()
}));

vi.mock('../../services/api.js', () => api);

const samplePolicy = {
  _id: '64b000000000000000000001', name: 'Example protections', description: 'Protect personal data',
  enabled: true, version: 1,
  rules: [{ ruleId: 'email-redact', category: 'EMAIL', action: 'REDACT', enabled: true }]
};

describe('Policies page', () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('lists policy details and exposes status and edit controls', async () => {
    api.getPolicies.mockResolvedValue([samplePolicy]);
    api.setPolicyEnabled.mockResolvedValue({ ...samplePolicy, enabled: false });
    render(<PoliciesPage />);

    expect(await screen.findByText('Example protections')).toBeInTheDocument();
    expect(screen.getByText('Protect personal data')).toBeInTheDocument();
    expect(screen.getByText('EMAIL')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Disable' }));
    await waitFor(() => expect(api.setPolicyEnabled).toHaveBeenCalledWith(samplePolicy._id, false));
  });

  it('submits a new policy through the API service', async () => {
    api.getPolicies.mockResolvedValue([]);
    api.createPolicy.mockResolvedValue({ ...samplePolicy });
    render(<PoliciesPage />);
    fireEvent.click(await screen.findByRole('button', { name: '＋ Create policy' }));

    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Policy name/), { target: { value: 'New rule set' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '＋ Add rule' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create policy' }));

    await waitFor(() => expect(api.createPolicy).toHaveBeenCalledWith(expect.objectContaining({
      name: 'New rule set', rules: [expect.objectContaining({ category: 'EMAIL', action: 'REDACT' })]
    })));
  });
});
