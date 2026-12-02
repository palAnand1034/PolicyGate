import mongoose from 'mongoose';
import { POLICY_ACTIONS, POLICY_CATEGORIES } from './policyValidation.js';

const { Schema } = mongoose;

const ruleSchema = new Schema({
  ruleId: { type: String, required: true, trim: true, minlength: 1, maxlength: 64 },
  category: { type: String, required: true, enum: POLICY_CATEGORIES },
  action: { type: String, required: true, enum: POLICY_ACTIONS },
  enabled: { type: Boolean, default: true },
  configuration: {
    type: Schema.Types.Mixed,
    validate: {
      validator: (value) => value === undefined || (value !== null && typeof value === 'object' && !Array.isArray(value)),
      message: 'Rule configuration must be an object.'
    }
  }
}, { _id: false, strict: 'throw' });

const policySchema = new Schema({
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
  description: { type: String, trim: true, maxlength: 500, default: '' },
  enabled: { type: Boolean, default: true },
  version: { type: Number, min: 1, default: 1 },
  rules: { type: [ruleSchema], default: [] },
  systemKey: { type: String, immutable: true, select: false }
}, { timestamps: true, strict: 'throw', versionKey: false });

policySchema.index(
  { systemKey: 1 },
  { unique: true, partialFilterExpression: { systemKey: { $type: 'string' } } }
);

export const Policy = mongoose.models.Policy ?? mongoose.model('Policy', policySchema);
