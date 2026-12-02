import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AuditLogsPage from './AuditLogsPage.jsx';
import { getAuditEvent, getAuditEvents } from '../../services/api.js';

vi.mock('../../services/api.js', () => ({ getAuditEvents: vi.fn(), getAuditEvent: vi.fn() }));

const event = { eventId: 'id1', requestId: 'req1', timestamp: '2026-01-02T00:00:00.000Z', outcome: 'SANITIZED', policyDecision: 'REDACT', reasonCode: 'RULE_REDACT', matchedCategories: ['EMAIL'], provider: { name: 'Mock' }, replacementCounts: [{ category: 'EMAIL', count: 1 }], policyReferences: [], policyVersions: [], durationMs: 9, prompt: 'alice@example.test', findings: [{ match: 'alice@example.test' }] };

describe('Audit Logs page', () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });
  it('renders safe events and filter controls without rendering sensitive fields', async () => {
    getAuditEvents.mockResolvedValue({ events: [event], pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 } });
    render(<AuditLogsPage />);
    expect(await screen.findByText('SANITIZED')).toBeInTheDocument();
    expect(screen.getByText('EMAIL: 1')).toBeInTheDocument();
    expect(screen.queryByText('alice@example.test')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'BLOCKED' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    await waitFor(() => expect(getAuditEvents).toHaveBeenLastCalledWith(expect.objectContaining({ outcome: 'BLOCKED' })));
  });

  it('supports event details and empty, loading, and error states', async () => {
    getAuditEvents.mockResolvedValueOnce({ events: [event], pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 } });
    getAuditEvent.mockResolvedValue({ ...event, prompt: 'alice@example.test' });
    render(<AuditLogsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Details' }));
    expect(await screen.findByRole('dialog', { name: 'Audit event details' })).toBeInTheDocument();
    expect(screen.queryByText('alice@example.test')).not.toBeInTheDocument();
    cleanup();
    getAuditEvents.mockResolvedValueOnce({ events: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } });
    render(<AuditLogsPage />);
    expect(await screen.findByText('No audit events yet')).toBeInTheDocument();
    cleanup();
    getAuditEvents.mockRejectedValueOnce(new Error('Audit history unavailable.'));
    render(<AuditLogsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Audit history unavailable.');
  });
});
