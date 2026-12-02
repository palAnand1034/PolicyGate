import { describe, expect, it, vi } from 'vitest';
import { createPolicyService, InvalidPolicyIdError, PolicyNotFoundError, seedDefaultPolicy } from '../src/modules/policies/policyService.js';

const validId = '64b000000000000000000001';

function queryResult(value) {
  return { exec: async () => value };
}

function makePolicy(fields = {}) {
  return {
    _id: validId,
    name: 'Example',
    description: '',
    enabled: true,
    version: 1,
    rules: [],
    ...fields,
    save: vi.fn(async function save() { return this; })
  };
}

describe('policy service', () => {
  it('increments version when rules change', async () => {
    const document = makePolicy();
    const model = { findById: vi.fn(() => queryResult(document)) };
    const service = createPolicyService(model);

    const updated = await service.update(validId, {
      rules: [{ ruleId: 'email-redact', category: 'EMAIL', action: 'REDACT' }]
    });

    expect(updated.version).toBe(2);
    expect(updated.save).toHaveBeenCalledOnce();
  });

  it('does not increment version for metadata or enabled-state changes', async () => {
    const document = makePolicy();
    const model = { findById: vi.fn(() => queryResult(document)) };
    const service = createPolicyService(model);

    await service.update(validId, { name: 'Renamed' });
    await service.setEnabled(validId, { enabled: false });

    expect(document.version).toBe(1);
    expect(document.enabled).toBe(false);
  });

  it('rejects invalid IDs and reports missing policies', async () => {
    const service = createPolicyService({ findById: vi.fn(() => queryResult(null)) });
    await expect(service.getById('not-an-id')).rejects.toBeInstanceOf(InvalidPolicyIdError);
    await expect(service.getById(validId)).rejects.toBeInstanceOf(PolicyNotFoundError);
  });

  it('does not replace an existing default policy during a repeated seed', async () => {
    const existing = makePolicy({ name: 'Admin edited this', version: 7 });
    const findOne = vi.fn(() => ({ select: () => queryResult(existing) }));
    const model = { findOne, create: vi.fn() };

    const result = await seedDefaultPolicy(model);

    expect(result.created).toBe(false);
    expect(result.policy.name).toBe('Admin edited this');
    expect(result.policy.version).toBe(7);
    expect(model.create).not.toHaveBeenCalled();
  });
});
