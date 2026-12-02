import mongoose from 'mongoose';

const { Schema } = mongoose;
const referenceSchema = new Schema({
  policyId: { type: String, required: true, maxlength: 64 },
  ruleId: { type: String, required: true, maxlength: 64 },
  category: { type: String, required: true, match: /^[A-Z][A-Z0-9_:-]{0,63}$/ },
  action: { type: String, required: true, enum: ['ALLOW', 'REDACT', 'BLOCK'] }
}, { _id: false, strict: 'throw' });
const versionSchema = new Schema({
  policyId: { type: String, required: true, maxlength: 64 },
  version: { type: Number, required: true, min: 1 }
}, { _id: false, strict: 'throw' });
const countSchema = new Schema({
  category: { type: String, required: true, match: /^[A-Z][A-Z0-9_:-]{0,63}$/ },
  count: { type: Number, required: true, min: 1 }
}, { _id: false, strict: 'throw' });

const auditEventSchema = new Schema({
  eventId: { type: String, required: true, unique: true, immutable: true, match: /^[0-9a-f-]{36}$/i },
  requestId: { type: String, required: true, maxlength: 64, index: true },
  timestamp: { type: Date, required: true, default: Date.now, index: true },
  outcome: { type: String, required: true, enum: ['ALLOWED', 'SANITIZED', 'BLOCKED', 'ERROR'], index: true },
  policyDecision: { type: String, enum: ['ALLOW', 'REDACT', 'BLOCK'], default: null },
  reasonCode: { type: String, match: /^[A-Z][A-Z0-9_]{0,63}$/, default: null },
  provider: { type: new Schema({ name: { type: String, maxlength: 64 }, type: { type: String, maxlength: 64 } }, { _id: false, strict: 'throw' }), default: null },
  matchedCategories: { type: [{ type: String, match: /^[A-Z][A-Z0-9_:-]{0,63}$/ }], default: [] },
  policyReferences: { type: [referenceSchema], default: [] },
  policyVersions: { type: [versionSchema], default: [] },
  replacementCounts: { type: [countSchema], default: [] },
  durationMs: { type: Number, min: 0, default: null },
  errorCode: { type: String, match: /^[A-Z][A-Z0-9_]{0,63}$/, default: null }
}, { timestamps: false, strict: 'throw', versionKey: false });

auditEventSchema.index({ timestamp: -1, _id: -1 });
auditEventSchema.index({ outcome: 1, timestamp: -1 });
auditEventSchema.index({ matchedCategories: 1, timestamp: -1 });

export const AuditEvent = mongoose.models.AuditEvent ?? mongoose.model('AuditEvent', auditEventSchema);
