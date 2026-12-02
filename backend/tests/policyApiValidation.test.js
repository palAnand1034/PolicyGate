import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

describe('policy API request validation', () => {
  it('rejects an unsupported action before attempting database access', async () => {
    const response = await request(app).post('/api/policies').send({
      name: 'Invalid rule', rules: [{ ruleId: 'email-rule', category: 'EMAIL', action: 'MASK' }]
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_POLICY');
    expect(response.body.error.message).toContain('ALLOW, REDACT, BLOCK');
  });

  it('rejects unsupported categories and extra rule fields', async () => {
    const category = await request(app).post('/api/policies').send({
      name: 'Invalid category', rules: [{ ruleId: 'address-rule', category: 'ADDRESS', action: 'BLOCK' }]
    });
    const extraField = await request(app).post('/api/policies').send({
      name: 'Invalid field', rules: [{ ruleId: 'email-rule', category: 'EMAIL', action: 'REDACT', rawValue: 'secret' }]
    });

    expect(category.status).toBe(400);
    expect(extraField.status).toBe(400);
  });

  it('rejects malformed policy IDs and status payloads without leaking internals', async () => {
    const badId = await request(app).get('/api/policies/not-an-object-id');
    const badStatus = await request(app).patch('/api/policies/64b000000000000000000001/status').send({ enabled: 'false' });

    expect(badId.status).toBe(400);
    expect(badStatus.status).toBe(400);
    expect(JSON.stringify(badStatus.body)).not.toMatch(/mongoose|stack|mongodb/i);
  });
});
