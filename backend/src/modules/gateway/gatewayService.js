import { detectionEngine } from '../detection/detectionEngine.js';
import { policyService } from '../policies/policyService.js';
import { evaluatePolicies } from '../policies/policyEngine.js';
import { sanitizeText } from '../sanitization/sanitizationEngine.js';
import { mockProvider } from '../providers/mockProvider.js';

export class GatewayFlowError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'GatewayFlowError';
    this.status = status;
    this.code = code;
  }
}

function failClosed(code, message, status = 503) {
  throw new GatewayFlowError(status, code, message);
}

function normalizePolicies(policies) {
  if (!Array.isArray(policies)) throw new Error('Invalid policy list.');
  return policies.map((policy) => {
    if (!policy || typeof policy !== 'object' || !Array.isArray(policy.rules)) throw new Error('Invalid policy record.');
    const id = policy._id ?? policy.id;
    if (id === undefined || typeof policy.enabled !== 'boolean') throw new Error('Invalid policy record.');
    return {
      id: String(id),
      version: Number.isInteger(policy.version) ? policy.version : 1,
      enabled: policy.enabled,
      rules: policy.rules.map((rule) => ({
        ruleId: rule.ruleId,
        category: rule.category,
        action: rule.action,
        enabled: rule.enabled
      }))
    };
  });
}

function safeCategories(items = []) {
  return [...new Set(items.map((item) => typeof item === 'string' ? item : item?.category).filter((item) => typeof item === 'string'))].sort();
}

function validateDecision(decision) {
  if (!decision || !['ALLOW', 'REDACT', 'BLOCK'].includes(decision.decision) ||
      typeof decision.reasonCode !== 'string' || !/^[A-Z][A-Z0-9_]{0,63}$/.test(decision.reasonCode) ||
      !Array.isArray(decision.matchedRules) || !Array.isArray(decision.unmatchedCategories)) return false;
  const actionRank = { ALLOW: 1, REDACT: 2, BLOCK: 3 };
  const categoryPattern = /^[A-Z][A-Z0-9_:-]{0,63}$/;
  if (!decision.unmatchedCategories.every((category) => typeof category === 'string' && categoryPattern.test(category))) return false;
  if (!decision.matchedRules.every((rule) => rule && typeof rule === 'object' &&
      typeof rule.category === 'string' && categoryPattern.test(rule.category) &&
      typeof rule.policyId === 'string' && typeof rule.ruleId === 'string' &&
      Object.hasOwn(actionRank, rule.action))) return false;
  const strongest = decision.matchedRules.reduce((action, rule) =>
    actionRank[rule.action] > actionRank[action] ? rule.action : action, 'ALLOW');
  if (decision.decision === 'ALLOW' && strongest !== 'ALLOW') return false;
  if (decision.decision === 'REDACT' && strongest !== 'REDACT') return false;
  return true;
}

function validateSanitizationResult(result, findings, decision) {
  if (!result || result.status !== 'SANITIZED' || typeof result.sanitizedText !== 'string' ||
      typeof result.replacementsApplied !== 'boolean' || !result.replacementCounts ||
      typeof result.replacementCounts !== 'object' || Array.isArray(result.replacementCounts) || !Array.isArray(result.placeholders)) return false;
  const redactedCategories = new Set(decision.matchedRules
    .filter(({ action }) => action === 'REDACT')
    .map(({ category }) => category));
  for (const finding of findings) {
    if (redactedCategories.has(finding.category) && result.sanitizedText.includes(finding.match)) return false;
  }
  const categoryPattern = /^[A-Z][A-Z0-9_:-]{0,63}$/;
  if (!Object.entries(result.replacementCounts).every(([category, count]) => categoryPattern.test(category) && Number.isInteger(count) && count > 0)) return false;
  return result.placeholders.every((item) => {
    if (!item || typeof item !== 'object' ||
        !Object.keys(item).every((key) => ['category', 'placeholder', 'occurrences'].includes(key)) ||
        typeof item.category !== 'string' || !categoryPattern.test(item.category) ||
        typeof item.placeholder !== 'string' || !Number.isInteger(item.occurrences) || item.occurrences <= 0) return false;
    return new RegExp(`^\\[${item.category}_[0-9]{3,}\\]$`).test(item.placeholder);
  });
}

/** Coordinate the shared security engines before the provider boundary. */
export function createGatewayService({
  policies = policyService,
  detector = detectionEngine,
  evaluator = evaluatePolicies,
  sanitizer = sanitizeText,
  provider = mockProvider
} = {}) {
  return {
    async chat(message) {
      let normalizedPolicies;
      try {
        normalizedPolicies = normalizePolicies(await policies.list());
      } catch {
        failClosed('POLICY_LOADING_FAILED', 'Policy configuration is unavailable; the request was not sent.');
      }

      let findings;
      try {
        findings = detector.scan(message).findings;
        if (!Array.isArray(findings)) throw new Error('Invalid detector result.');
      } catch {
        failClosed('DETECTION_FAILED', 'The request could not be safely inspected.');
      }

      let policyDecision;
      try {
        policyDecision = evaluator(findings, normalizedPolicies);
        if (!validateDecision(policyDecision)) throw new Error('Invalid policy decision.');
      } catch {
        failClosed('POLICY_EVALUATION_FAILED', 'The request could not be safely evaluated.');
      }

      const safeMetadata = {
        reasonCode: policyDecision.reasonCode,
        unmatchedCategories: safeCategories(policyDecision.unmatchedCategories),
        matchedCategories: safeCategories(policyDecision.matchedRules)
      };

      if (policyDecision.decision === 'BLOCK') {
        return {
          status: 'BLOCKED', decision: 'BLOCK', ...safeMetadata,
          replacementsApplied: false, replacementCounts: {}, placeholders: [],
        auditMetadata: buildAuditMetadata(policyDecision, normalizedPolicies, findings, null, {}, null),
          explanation: 'The policy decision blocks this request. It was not sent to a provider.'
        };
      }

      let approvedPrompt = message;
      let sanitization = { replacementsApplied: false, replacementCounts: {}, placeholders: [] };
      if (policyDecision.decision === 'REDACT') {
        try {
          sanitization = sanitizer({ text: message, findings, decision: policyDecision });
          if (!validateSanitizationResult(sanitization, findings, policyDecision)) throw new Error('Invalid sanitization result.');
          approvedPrompt = sanitization.sanitizedText;
        } catch {
          failClosed('SANITIZATION_FAILED', 'The request could not be safely sanitized; it was not sent.');
        }
      }

      if (typeof approvedPrompt !== 'string' || typeof provider?.complete !== 'function' ||
          typeof provider.name !== 'string' || typeof provider.type !== 'string') {
        failClosed('PROVIDER_UNAVAILABLE', 'No compatible provider is available.', 503);
      }

      let providerResponse;
      try {
        // This is the sole provider call site. The adapter only receives the approved text.
        providerResponse = await provider.complete({ prompt: approvedPrompt });
        if (typeof providerResponse !== 'string') throw new Error('Invalid provider response.');
      } catch {
        failClosed('PROVIDER_REQUEST_FAILED', 'The provider could not complete the request.', 502);
      }

      return {
        status: policyDecision.decision === 'REDACT' ? 'SANITIZED' : 'ALLOWED',
        decision: policyDecision.decision,
        ...safeMetadata,
        provider: { name: provider.name, type: provider.type },
        response: { text: providerResponse },
        replacementsApplied: sanitization.replacementsApplied,
        replacementCounts: sanitization.replacementCounts,
        placeholders: sanitization.placeholders,
        auditMetadata: buildAuditMetadata(policyDecision, normalizedPolicies, findings, provider, sanitization.replacementCounts, null),
        explanation: policyDecision.decision === 'REDACT'
          ? 'The request was sanitized according to policy and sent to the mock provider.'
          : 'The request was allowed by policy and sent to the mock provider.'
      };
    }
  };
}

function buildAuditMetadata(decision, policies, findings, provider, replacementCounts, errorCode) {
  const referencedPolicyIds = new Set(decision.matchedRules.map((rule) => rule.policyId));
  return {
    outcome: decision.decision === 'BLOCK' ? 'BLOCKED' : decision.decision === 'REDACT' ? 'SANITIZED' : 'ALLOWED',
    policyDecision: decision.decision,
    reasonCode: decision.reasonCode,
    provider: provider ? { name: provider.name, type: provider.type } : null,
    matchedCategories: safeCategories(findings),
    policyReferences: decision.matchedRules.map(({ policyId, ruleId, category, action }) => ({ policyId, ruleId, category, action })),
    policyVersions: policies.map(({ id, version }) => ({ policyId: id, version })),
    replacementCounts: Object.entries(replacementCounts).map(([category, count]) => ({ category, count })),
    errorCode
  };
}

export const gatewayService = createGatewayService();
