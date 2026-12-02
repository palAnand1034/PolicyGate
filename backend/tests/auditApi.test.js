import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';

const event = { eventId: 'f0b33cb5-092f-4f95-8b60-f6a079f2bf30', requestId: 'f0b33cb5-092f-4f95-8b60-f6a079f2bf31', timestamp: '2026-01-02T00:00:00.000Z', outcome: 'BLOCKED', policyDecision: 'BLOCK', reasonCode: 'RULE_BLOCK', matchedCategories: ['API_KEY'], provider: null, replacementCounts: [], policyReferences: [], policyVersions: [], durationMs: 4, errorCode: null };

function setup() {
  const audit = { record: vi.fn(), list: vi.fn(async (query) => ({ events: [event], pagination: { page: query.page, pageSize: query.pageSize, total: 1, totalPages: 1 } })), getById: vi.fn(async () => event) };
  return { app: createApp({ audit }), audit };
}

describe('Audit API', () => {
  it('validates filters and returns safe paginated results', async () => {
    const { app, audit } = setup();
    const response = await request(app).get('/api/audit?outcome=BLOCKED&category=API_KEY&page=1&pageSize=10&from=2026-01-01&to=2026-01-03');
    expect(response.status).toBe(200);
    expect(response.body.events[0]).toEqual(event);
    expect(audit.list).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'BLOCKED', category: 'API_KEY', pageSize: 10 }));
    expect((await request(app).get('/api/audit?pageSize=101')).status).toBe(400);
    expect((await request(app).get('/api/audit?outcome=NOPE')).status).toBe(400);
    expect((await request(app).get('/api/audit?decision=NOPE')).status).toBe(400);
    expect((await request(app).get('/api/audit?from=2026-02-31')).status).toBe(400);
    expect((await request(app).get('/api/audit?from=2026-03-01&to=2026-02-01')).status).toBe(400);
  });

  it('returns allowlisted detail and safe missing-database errors', async () => {
    const { app, audit } = setup();
    const detail = await request(app).get(`/api/audit/${event.eventId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.event).toEqual(event);
    audit.list.mockRejectedValueOnce(new Error('mongo host credential connection string'));
    const failed = await request(app).get('/api/audit');
    expect(failed.status).toBe(500);
    expect(JSON.stringify(failed.body)).not.toMatch(/mongo host|credential|connection string/i);
  });
});
