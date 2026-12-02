import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getConfig } from '../src/config/env.js';
import { AuditEvent } from '../src/modules/audit/auditModel.js';
import { createAuditService } from '../src/modules/audit/auditService.js';

const config = getConfig();
const testMongoUri = config.mongoTestUri || 'mongodb://127.0.0.1:27017/policygate_test';
const testDatabaseIsSeparate = config.mongoDatabase !== config.mongoTestDatabase;
let databaseAvailable = false;

if (!testDatabaseIsSeparate) {
  console.warn('Audit MongoDB tests skipped: test database name must differ from the application database name.');
} else {
  try {
    await mongoose.connect(testMongoUri, { dbName: config.mongoTestDatabase, serverSelectionTimeoutMS: 12000 });
    databaseAvailable = true;
  } catch (error) {
    console.warn(`Audit MongoDB tests skipped: test database unavailable (${error.name}).`);
  }
}

const databaseSuite = databaseAvailable && testDatabaseIsSeparate ? describe : describe.skip;
const audit = createAuditService();
const app = createApp({ audit });
const syntheticPolicy = [{ name: 'Synthetic audit integration policy', enabled: true, rules: [] }];

databaseSuite('Audit persistence and API with MongoDB test database', () => {
  beforeEach(async () => AuditEvent.deleteMany({}));
  afterAll(async () => {
    // Destructive cleanup is limited to the dedicated test database's audit collection.
    await AuditEvent.deleteMany({});
    await mongoose.disconnect();
  });

  it('persists an allowlisted Gateway event and retrieves safe detail from MongoDB', async () => {
    const saved = await audit.record({
      outcome: 'SANITIZED', policyDecision: 'REDACT', reasonCode: 'RULE_REDACT',
      matchedCategories: ['EMAIL'], policyReferences: [{ policyId: 'synthetic-policy', ruleId: 'email-redact', category: 'EMAIL', action: 'REDACT' }],
      policyVersions: [{ policyId: 'synthetic-policy', version: 2 }], replacementCounts: { EMAIL: 1 },
      provider: { name: 'Synthetic Mock', type: 'mock' }, durationMs: 7,
      prompt: 'synthetic-private-value@example.test', sanitizedPrompt: 'synthetic redacted text',
      findings: [{ match: 'synthetic-private-value@example.test' }], placeholders: [{ original: 'private', placeholder: '[EMAIL_001]' }], response: 'synthetic provider output'
    });
    const stored = await AuditEvent.collection.findOne({ eventId: saved.eventId });
    expect(stored).toBeTruthy();
    for (const forbidden of ['prompt', 'sanitizedPrompt', 'findings', 'placeholders', 'response']) expect(stored).not.toHaveProperty(forbidden);
    expect(JSON.stringify(stored)).not.toContain('synthetic-private-value@example.test');

    const detail = await request(app).get(`/api/audit/${saved.eventId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.event).toMatchObject({ eventId: saved.eventId, outcome: 'SANITIZED', policyDecision: 'REDACT', matchedCategories: ['EMAIL'] });
    expect(JSON.stringify(detail.body)).not.toContain('synthetic-private-value@example.test');
  });

  it('retrieves persisted events newest-first with pagination and category/decision/date filters', async () => {
    const older = await audit.record({ outcome: 'ALLOWED', policyDecision: 'ALLOW', reasonCode: 'NO_FINDINGS', provider: { name: 'Synthetic Mock', type: 'mock' } });
    const middle = await audit.record({ outcome: 'SANITIZED', policyDecision: 'REDACT', reasonCode: 'RULE_REDACT', matchedCategories: ['EMAIL'], replacementCounts: { EMAIL: 1 } });
    const newest = await audit.record({ outcome: 'BLOCKED', policyDecision: 'BLOCK', reasonCode: 'RULE_BLOCK', matchedCategories: ['API_KEY'] });

    const firstPage = await request(app).get('/api/audit?page=1&pageSize=2');
    expect(firstPage.status).toBe(200);
    expect(firstPage.body.pagination).toMatchObject({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    expect(firstPage.body.events.map(({ eventId }) => eventId)).toEqual([newest.eventId, middle.eventId]);
    const secondPage = await request(app).get('/api/audit?page=2&pageSize=2');
    expect(secondPage.body.events.map(({ eventId }) => eventId)).toEqual([older.eventId]);

    const eventDate = middle.timestamp.toISOString().slice(0, 10);
    const categoryDecisionFiltered = await request(app).get('/api/audit?category=EMAIL&decision=REDACT');
    expect(categoryDecisionFiltered.body.events.map(({ eventId }) => eventId)).toEqual([middle.eventId]);
    const dateFiltered = await request(app).get(`/api/audit?from=${eventDate}&to=${eventDate}`);
    expect(dateFiltered.body.events.map(({ eventId }) => eventId)).toEqual([newest.eventId, middle.eventId, older.eventId]);
    const statusFiltered = await request(app).get('/api/audit?status=BLOCKED');
    expect(statusFiltered.body.events.map(({ eventId }) => eventId)).toEqual([newest.eventId]);
  });

  it('does not persist Simulation or Test Bench activity', async () => {
    const before = await AuditEvent.countDocuments({});
    const simulation = await request(app).post('/api/simulation/run').send({ message: 'Synthetic safe simulation input', policies: syntheticPolicy });
    expect(simulation.status).toBe(200);
    const testBench = await request(app).post('/api/test-bench/run').send({ policies: syntheticPolicy });
    expect(testBench.status).toBe(200);
    expect(await AuditEvent.countDocuments({})).toBe(before);
  });
});
