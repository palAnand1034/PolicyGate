import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

vi.mock('../src/config/database.js', () => ({
  getDatabaseStatus: vi.fn(() => 'disconnected')
}));

describe('GET /api/health', () => {
  afterEach(() => vi.clearAllMocks());

  it('reports API availability and the actual disconnected database state', async () => {
    const response = await request(createApp()).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body.service).toBe('PolicyGate API');
    expect(response.body.status).toBe('degraded');
    expect(response.body.database).toBe('disconnected');
  });

  it('rejects unknown API paths with a safe JSON error', async () => {
    const response = await request(createApp()).get('/api/not-a-route');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
