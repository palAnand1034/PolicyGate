import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { AuditEvent } from './auditModel.js';

const CATEGORY = /^[A-Z][A-Z0-9_:-]{0,63}$/;
const CODE = /^[A-Z][A-Z0-9_]{0,63}$/;
const OUTCOMES = new Set(['ALLOWED', 'SANITIZED', 'BLOCKED', 'ERROR']);

export class AuditUnavailableError extends Error {
  constructor() { super('Audit storage is unavailable.'); this.name = 'AuditUnavailableError'; this.code = 'AUDIT_UNAVAILABLE'; }
}

export function createAuditService(Model = AuditEvent, { isConnected = () => mongoose.connection.readyState === 1 } = {}) {
  return {
    async record(input) {
      if (!isConnected()) throw new AuditUnavailableError();
      const safe = {
        eventId: randomUUID(),
        requestId: typeof input.requestId === 'string' && /^[0-9a-f-]{36}$/i.test(input.requestId) ? input.requestId : randomUUID(),
        timestamp: new Date(),
        outcome: OUTCOMES.has(input.outcome) ? input.outcome : 'ERROR',
        policyDecision: ['ALLOW', 'REDACT', 'BLOCK'].includes(input.policyDecision) ? input.policyDecision : null,
        reasonCode: typeof input.reasonCode === 'string' && CODE.test(input.reasonCode) ? input.reasonCode : null,
        provider: safeProvider(input.provider),
        matchedCategories: safeCategories(input.matchedCategories),
        policyReferences: safeReferences(input.policyReferences),
        policyVersions: safeVersions(input.policyVersions),
        replacementCounts: safeCounts(input.replacementCounts),
        durationMs: Number.isFinite(input.durationMs) && input.durationMs >= 0 ? Math.round(input.durationMs) : null,
        errorCode: typeof input.errorCode === 'string' && CODE.test(input.errorCode) ? input.errorCode : null
      };
      return Model.create(safe);
    },

    async list({ page, pageSize, outcome, decision, category, from, to }) {
      if (!isConnected()) throw new AuditUnavailableError();
      const filter = {};
      if (outcome) filter.outcome = outcome;
      if (decision) filter.policyDecision = decision;
      if (category) filter.matchedCategories = category;
      if (from || to) filter.timestamp = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
      const [rows, total] = await Promise.all([
        Model.find(filter).sort({ timestamp: -1, _id: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean().exec(),
        Model.countDocuments(filter).exec()
      ]);
      return { events: rows.map(serializeAuditEvent), pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
    },

    async getById(id) {
      if (!isConnected()) throw new AuditUnavailableError();
      const row = await Model.findOne({ eventId: id }).lean().exec();
      return row ? serializeAuditEvent(row) : null;
    }
  };
}

function safeProvider(value) {
  if (!value || typeof value !== 'object') return null;
  return {
    ...(typeof value.name === 'string' ? { name: value.name.slice(0, 64) } : {}),
    ...(typeof value.type === 'string' ? { type: value.type.slice(0, 64) } : {})
  };
}
function safeCategories(items) { return Array.isArray(items) ? [...new Set(items.filter((item) => typeof item === 'string' && CATEGORY.test(item)))].sort() : []; }
function safeReferences(items) {
  if (!Array.isArray(items)) return [];
  return items.filter((item) => item && typeof item.policyId === 'string' && typeof item.ruleId === 'string' && CATEGORY.test(item.category) && ['ALLOW', 'REDACT', 'BLOCK'].includes(item.action))
    .map(({ policyId, ruleId, category, action }) => ({ policyId: policyId.slice(0, 64), ruleId: ruleId.slice(0, 64), category, action }));
}
function safeVersions(items) {
  if (!Array.isArray(items)) return [];
  return items.filter((item) => item && typeof item.policyId === 'string' && Number.isInteger(item.version) && item.version > 0)
    .map(({ policyId, version }) => ({ policyId: policyId.slice(0, 64), version }));
}
function safeCounts(value) {
  const pairs = Array.isArray(value) ? value.map((item) => [item?.category, item?.count]) : Object.entries(value && typeof value === 'object' ? value : {});
  return pairs.filter(([category, count]) => typeof category === 'string' && CATEGORY.test(category) && Number.isInteger(count) && count > 0)
    .map(([category, count]) => ({ category, count }));
}

const RESPONSE_FIELDS = ['eventId', 'requestId', 'timestamp', 'outcome', 'policyDecision', 'reasonCode', 'provider', 'matchedCategories', 'policyReferences', 'policyVersions', 'replacementCounts', 'durationMs', 'errorCode'];
export function serializeAuditEvent(event) {
  return Object.fromEntries(RESPONSE_FIELDS.filter((key) => event[key] !== undefined).map((key) => [key, event[key]]));
}

export const auditService = createAuditService();
