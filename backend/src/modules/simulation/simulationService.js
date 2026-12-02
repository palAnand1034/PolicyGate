import { detectionEngine } from '../detection/detectionEngine.js';
import { evaluatePolicies } from '../policies/policyEngine.js';
import { validatePolicyInput } from '../policies/policyValidation.js';
import { policyService } from '../policies/policyService.js';
import { sanitizeText } from '../sanitization/sanitizationEngine.js';

const MAX_MESSAGE_LENGTH = 100_000;

export class SimulationInputError extends Error {
  constructor(message, { status = 400, code = 'INVALID_SIMULATION_INPUT' } = {}) {
    super(message);
    this.name = 'SimulationInputError';
    this.status = status;
    this.code = code;
  }
}

function normalizePolicy(policy, id) {
  return {
    id,
    enabled: policy.enabled,
    rules: policy.rules.map((rule) => ({
      ruleId: rule.ruleId,
      category: rule.category,
      action: rule.action,
      enabled: rule.enabled
    }))
  };
}

function validateSimulationInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new SimulationInputError('Simulation body must be an object.');
  const { message } = input;
  if (typeof message !== 'string' || !message.trim()) throw new SimulationInputError('Message must be a non-empty string.');
  if (message.length > MAX_MESSAGE_LENGTH) {
    throw new SimulationInputError('Message must not exceed 100000 characters.', { status: 413, code: 'SIMULATION_INPUT_TOO_LARGE' });
  }
  const hasPolicyIds = Object.hasOwn(input, 'policyIds');
  const hasPolicies = Object.hasOwn(input, 'policies');
  if (hasPolicyIds === hasPolicies) throw new SimulationInputError('Provide either policyIds or temporary policies.');
  if (Object.keys(input).some((key) => !['message', 'policyIds', 'policies'].includes(key))) {
    throw new SimulationInputError('Only message and one policy selection field are supported.');
  }
  if (hasPolicyIds) {
    if (!Array.isArray(input.policyIds) || input.policyIds.length > 64 ||
        !input.policyIds.every((id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id)) ||
        new Set(input.policyIds).size !== input.policyIds.length) {
      throw new SimulationInputError('policyIds must be a list of unique MongoDB policy IDs.');
    }
  }
  if (hasPolicies && (!Array.isArray(input.policies) || input.policies.length > 64)) {
    throw new SimulationInputError('Temporary policies must be an array of at most 64 policies.');
  }
  return { message, hasPolicyIds, policyIds: input.policyIds, temporaryPolicies: input.policies };
}

function safeFinding(finding) {
  return {
    category: finding.category,
    start: finding.start,
    end: finding.end,
    detector: finding.detector,
    confidence: finding.confidence
  };
}

function safeSimulationResult(findings, decision, sanitization) {
  return {
    simulation: true,
    status: decision.decision === 'BLOCK' ? 'BLOCKED' : decision.decision === 'REDACT' ? 'SANITIZED' : 'ALLOWED',
    decision: decision.decision,
    reasonCode: decision.reasonCode,
    explanation: decision.explanation,
    findings: findings.map(safeFinding),
    matchedRules: decision.matchedRules.map(({ category, policyId, ruleId, action }) => ({ category, policyId, ruleId, action })),
    winningRule: decision.winningRule ? {
      category: decision.winningRule.category,
      policyId: decision.winningRule.policyId,
      ruleId: decision.winningRule.ruleId,
      action: decision.winningRule.action
    } : null,
    unmatchedCategories: decision.unmatchedCategories,
    sanitizedText: sanitization?.sanitizedText ?? null,
    previewOmitted: sanitization?.previewOmitted ?? false,
    replacementsApplied: sanitization?.replacementsApplied ?? false,
    replacementCounts: sanitization?.replacementCounts ?? {},
    placeholders: sanitization?.placeholders?.map(({ category, placeholder, occurrences }) => ({ category, placeholder, occurrences })) ?? []
  };
}

/**
 * Run a non-persistent preview through the shared security engines. No provider is a dependency.
 * @param {{message:string, policyIds?:string[], policies?:object[]}} input
 */
export function createSimulationService({
  policies: policyStore = policyService,
  detector = detectionEngine,
  evaluator = evaluatePolicies,
  sanitizer = sanitizeText
} = {}) {
  return {
    async simulate(input) {
      const request = validateSimulationInput(input);
      let simulationPolicies;

      if (request.hasPolicyIds) {
        if (request.policyIds.length === 0) simulationPolicies = [];
        else {
          let storedPolicies;
          try {
            storedPolicies = await policyStore.list();
            if (!Array.isArray(storedPolicies)) throw new Error('Invalid policy list.');
          } catch {
            throw new SimulationInputError('Saved policies could not be loaded; simulation was not run.', {
              status: 503, code: 'SIMULATION_POLICY_LOAD_FAILED'
            });
          }
          const requested = new Set(request.policyIds);
          const selected = storedPolicies.filter((policy) => requested.has(String(policy._id ?? policy.id)));
          if (selected.length !== requested.size) {
            throw new SimulationInputError('One or more selected policies were not found.', { status: 404, code: 'SIMULATION_POLICY_NOT_FOUND' });
          }
          simulationPolicies = selected.map((policy) => normalizePolicy(policy, String(policy._id ?? policy.id)));
        }
      } else {
        simulationPolicies = request.temporaryPolicies.map((policy, index) => {
          const normalized = validatePolicyInput(policy);
          return normalizePolicy(normalized, `temporary-policy-${String(index + 1).padStart(2, '0')}`);
        });
      }

      let findings;
      let decision;
      try {
        findings = detector.scan(request.message).findings;
        decision = evaluator(findings, simulationPolicies);
      } catch {
        throw new SimulationInputError('The sample could not be safely inspected and evaluated.', {
          status: 500, code: 'SIMULATION_ENGINE_FAILED'
        });
      }
      if (!Array.isArray(findings) || !decision || !['ALLOW', 'REDACT', 'BLOCK'].includes(decision.decision) ||
          !Array.isArray(decision.matchedRules) || !Array.isArray(decision.unmatchedCategories)) {
        throw new SimulationInputError('The security engines returned an unexpected result.', {
          status: 500, code: 'SIMULATION_ENGINE_FAILED'
        });
      }

      if (decision.decision !== 'REDACT') return safeSimulationResult(findings, decision, null);

      let sanitization;
      try {
        sanitization = sanitizer({ text: request.message, findings, decision });
        if (!sanitization || sanitization.status !== 'SANITIZED' || typeof sanitization.sanitizedText !== 'string' ||
            typeof sanitization.replacementsApplied !== 'boolean' || !Array.isArray(sanitization.placeholders) ||
            !sanitization.replacementCounts || typeof sanitization.replacementCounts !== 'object') throw new Error('Invalid sanitization result.');
        const rank = { ALLOW: 1, REDACT: 2, BLOCK: 3 };
        const actionByCategory = new Map();
        for (const rule of decision.matchedRules) {
          if (rank[rule.action] > rank[actionByCategory.get(rule.category) ?? 'ALLOW']) actionByCategory.set(rule.category, rule.action);
        }
        const redactedValueRemains = findings.some((finding) => actionByCategory.get(finding.category) === 'REDACT' &&
          sanitization.sanitizedText.includes(finding.match));
        if (redactedValueRemains) throw new Error('Redacted value remains.');
        const previewContainsFinding = findings.some((finding) => sanitization.sanitizedText.includes(finding.match));
        const safeCategory = /^[A-Z][A-Z0-9_:-]{0,63}$/;
        const safeCounts = sanitization.replacementCounts && typeof sanitization.replacementCounts === 'object' &&
          !Array.isArray(sanitization.replacementCounts) && Object.entries(sanitization.replacementCounts)
            .every(([category, count]) => safeCategory.test(category) && Number.isInteger(count) && count > 0);
        const safePlaceholders = sanitization.placeholders.every((item) => item && typeof item === 'object' &&
          typeof item.category === 'string' && safeCategory.test(item.category) &&
          typeof item.placeholder === 'string' && new RegExp(`^\\[${item.category}_[0-9]{3,}\\]$`).test(item.placeholder) &&
          Number.isInteger(item.occurrences) && item.occurrences > 0);
        if (!safeCounts || !safePlaceholders) throw new Error('Sanitizer returned unsafe metadata.');
        // ALLOW and unmatched findings remain in the applied prompt. Suppress the preview if it would expose them.
        if (previewContainsFinding) sanitization = { ...sanitization, sanitizedText: null, previewOmitted: true };
        else sanitization = { ...sanitization, previewOmitted: false };
      } catch {
        throw new SimulationInputError('The sample could not be safely sanitized.', {
          status: 500, code: 'SIMULATION_SANITIZATION_FAILED'
        });
      }
      return safeSimulationResult(findings, decision, sanitization);
    }
  };
}

export const simulationService = createSimulationService();
