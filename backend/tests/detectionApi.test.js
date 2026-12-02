import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

describe('POST /api/detection/scan', () => {
  it('returns structured findings and exact spans without policy or provider behavior', async () => {
    const text = 'Contact person@example.com';
    const response = await request(app).post('/api/detection/scan').send({ text });
    expect(response.status).toBe(200);
    expect(response.body.count).toBe(1);
    expect(response.body.findings[0]).toMatchObject({
      category: 'EMAIL', start: 8, end: 26, match: 'person@example.com', detector: 'email', confidence: 1
    });
  });

  it('accepts empty text and rejects missing, non-string, extra, and oversized input', async () => {
    const empty = await request(app).post('/api/detection/scan').send({ text: '' });
    const missing = await request(app).post('/api/detection/scan').send({});
    const invalid = await request(app).post('/api/detection/scan').send({ text: 123 });
    const extra = await request(app).post('/api/detection/scan').send({ text: 'safe', mode: 'debug' });
    const oversized = await request(app).post('/api/detection/scan').send({ text: 'x'.repeat(100_001) });

    expect(empty.status).toBe(200);
    expect(empty.body).toEqual({ count: 0, findings: [] });
    expect(missing.status).toBe(400);
    expect(invalid.status).toBe(400);
    expect(extra.status).toBe(400);
    expect(oversized.status).toBe(413);
  });

  it('proves production requests cannot access the raw-finding scan endpoint', async () => {
    const productionApp = createApp({ nodeEnv: 'production' });
    const response = await request(productionApp).post('/api/detection/scan').send({ text: 'sample@example.test' });
    expect(response.status).toBe(404);
  });

  it('returns matched values only in the response and emits no prompt/finding logs', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await request(app).post('/api/detection/scan').send({ text: 'password="SyntheticOnly-42"' });
      expect(response.status).toBe(200);
      expect(response.body.findings[0].match).toBe('SyntheticOnly-42');
      expect(log).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
      warn.mockRestore();
      error.mockRestore();
    }
  });
});
