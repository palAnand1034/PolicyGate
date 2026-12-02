import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from './App.jsx';

vi.mock('./services/api.js', () => ({
  getHealth: vi.fn().mockResolvedValue({ status: 'degraded', database: 'disconnected' }),
  getPolicies: vi.fn().mockResolvedValue([]),
  runSimulation: vi.fn(),
  getTestBenchSuite: vi.fn().mockResolvedValue({ id: 'suite-test', name: 'Test suite', testCaseCount: 0, testCases: [] }),
  runTestBench: vi.fn(),
  getAuditEvents: vi.fn().mockResolvedValue({ events: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } }),
  getAuditEvent: vi.fn()
}));

describe('PolicyGate dashboard shell', () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('shows the dashboard and the real API/database connectivity status', async () => {
    render(<App />);
    expect(await screen.findByText('API connected')).toBeInTheDocument();
    expect(screen.getByText('MongoDB disconnected')).toBeInTheDocument();
    expect(screen.getByText('Good morning, admin')).toBeInTheDocument();
  });

  it('opens the implemented Security Test Bench from navigation', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Security Test Bench/ }));
    expect(await screen.findByRole('heading', { name: 'AI Security Test Bench' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Test suite' })).toBeInTheDocument();
  });

  it('opens Audit Logs from navigation and displays its privacy notice', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Audit Logs/ }));
    expect(await screen.findByRole('heading', { name: 'Audit Logs' })).toBeInTheDocument();
    expect(await screen.findByText('No audit events yet')).toBeInTheDocument();
    expect(screen.getByText(/intentionally exclude original prompts/)).toBeInTheDocument();
  });
});
