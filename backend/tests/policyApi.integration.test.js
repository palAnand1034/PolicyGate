import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getConfig } from '../src/config/env.js';
import { Policy } from '../src/modules/policies/policyModel.js';
import { seedDefaultPolicy } from '../src/modules/policies/policyService.js';

const config = getConfig();
const testMongoUri = config.mongoTestUri || 'mongodb://127.0.0.1:27017/policygate_test';
const testMongoDatabase = config.mongoTestDatabase;
let databaseAvailable = false;

if (testMongoDatabase === config.mongoDatabase) {
  console.warn('Policy API integration tests skipped: test database name must differ from the application database name.');
} else {
  try {
    await mongoose.connect(testMongoUri, { dbName: testMongoDatabase, serverSelectionTimeoutMS: 12000 });
    databaseAvailable = true;
  } catch (error) {
    console.warn(`Policy API integration tests skipped: test MongoDB is unavailable (${error.name}).`);
  }
}

const databaseDescribe = databaseAvailable ? describe : describe.skip;
const app = createApp();

databaseDescribe('policy API with MongoDB', () => {
  beforeEach(async () => Policy.deleteMany({}));
  afterAll(async () => {
    await Policy.deleteMany({});
    await mongoose.disconnect();
  });

  it('creates, lists, and retrieves policies', async () => {
    const create = await request(app).post('/api/policies').send({
      name: 'Prompt guard', description: 'Protect common personal data',
      rules: [{ ruleId: 'email-redact', category: 'EMAIL', action: 'REDACT' }]
    });
    expect(create.status).toBe(201);
    expect(create.body.policy.version).toBe(1);
    expect(create.body.policy.rules[0].enabled).toBe(true);

    const list = await request(app).get('/api/policies');
    expect(list.status).toBe(200);
    expect(list.body.policies).toHaveLength(1);

    const get = await request(app).get(`/api/policies/${create.body.policy._id}`);
    expect(get.status).toBe(200);
    expect(get.body.policy.name).toBe('Prompt guard');
  });

  it('updates metadata, versions rule changes, and toggles enabled state', async () => {
    const created = await request(app).post('/api/policies').send({ name: 'Version test', rules: [] });
    const id = created.body.policy._id;

    const metadata = await request(app).put(`/api/policies/${id}`).send({ name: 'Renamed' });
    expect(metadata.status).toBe(200);
    expect(metadata.body.policy.version).toBe(1);

    const rules = await request(app).put(`/api/policies/${id}`).send({
      rules: [{ ruleId: 'api-key-block', category: 'API_KEY', action: 'BLOCK' }]
    });
    expect(rules.body.policy.version).toBe(2);

    const status = await request(app).patch(`/api/policies/${id}/status`).send({ enabled: false });
    expect(status.body.policy.enabled).toBe(false);
    expect(status.body.policy.version).toBe(2);
  });

  it('deletes a policy and returns not found for a deleted record', async () => {
    const created = await request(app).post('/api/policies').send({ name: 'Delete me', rules: [] });
    const id = created.body.policy._id;

    expect((await request(app).delete(`/api/policies/${id}`)).status).toBe(204);
    expect((await request(app).get(`/api/policies/${id}`)).status).toBe(404);
  });

  it('rejects invalid fields and invalid policy IDs with safe client errors', async () => {
    const invalidAction = await request(app).post('/api/policies').send({
      name: 'Bad rule', rules: [{ ruleId: 'unknown-action', category: 'EMAIL', action: 'MASK' }]
    });
    expect(invalidAction.status).toBe(400);
    expect(invalidAction.body.error.code).toBe('INVALID_POLICY');
    expect(invalidAction.body.error.message).not.toMatch(/stack|mongoose|mongo/i);

    const invalidId = await request(app).get('/api/policies/nope');
    expect(invalidId.status).toBe(400);
  });

  it('seeds the example policy once and preserves later administrator changes', async () => {
    const firstSeed = await seedDefaultPolicy();
    firstSeed.policy.name = 'Administrator version';
    firstSeed.policy.version = 4;
    await firstSeed.policy.save();

    const secondSeed = await seedDefaultPolicy();
    expect(firstSeed.created).toBe(true);
    expect(secondSeed.created).toBe(false);
    expect(secondSeed.policy.name).toBe('Administrator version');
    expect(secondSeed.policy.version).toBe(4);
  });
});
