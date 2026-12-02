const ACTION_RANK = Object.freeze({ ALLOW: 1, REDACT: 2, BLOCK: 3 });
const ACTION_REASON = Object.freeze({
  ALLOW: 'RULE_ALLOW',
  REDACT: 'RULE_REDACT',
  BLOCK: 'RULE_BLOCK'
});

export class PolicyEvaluationInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PolicyEvaluationInputError';
    this.code = 'INVALID_POLICY_EVALUATION_INPUT';
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeCategory(value, label) {
  if (typeof value !== 'string' || !/^[A-Za-z][A-Za-z0-9_:-]{0,63}$/.test(value.trim())) {
    throw new PolicyEvaluationInputError(`${label} category must be a non-empty category identifier.`);
  }
  return value.trim().toUpperCase();
}

function validateInputs(findings, policies) {
  if (!Array.isArray(findings)) throw new PolicyEvaluationInputError('Findings must be an array.');
  if (!Array.isArray(policies)) throw new PolicyEvaluationInputError('Policies must be an array.');

  const cleanFindings = findings.map((finding, index) => {
    if (!isRecord(finding)) throw new PolicyEvaluationInputError(`Finding ${index + 1} must be an object.`);
    const category = normalizeCategory(finding.category, `Finding ${index + 1}`);
    if (finding.start !== undefined && (!Number.isInteger(finding.start) || finding.start < 0)) {
      throw new PolicyEvaluationInputError(`Finding ${index + 1} start must be a non-negative integer.`);
    }
    if (finding.end !== undefined && (!Number.isInteger(finding.end) || finding.end < 0 ||
        (finding.start !== undefined && finding.end < finding.start))) {
      throw new PolicyEvaluationInputError(`Finding ${index + 1} end must be an integer at or after start.`);
    }
    if (finding.detector !== undefined && typeof finding.detector !== 'string') {
      throw new PolicyEvaluationInputError(`Finding ${index + 1} detector must be a string.`);
    }
    if (finding.confidence !== undefined && (!Number.isFinite(finding.confidence) || finding.confidence < 0 || finding.confidence > 1)) {
      throw new PolicyEvaluationInputError(`Finding ${index + 1} confidence must be between 0 and 1.`);
    }
    return {
      category,
      ...(finding.start === undefined ? {} : { start: finding.start }),
      ...(finding.end === undefined ? {} : { end: finding.end }),
      ...(finding.detector === undefined ? {} : { detector: finding.detector }),
      ...(finding.confidence === undefined ? {} : { confidence: finding.confidence })
    };
  });

  const cleanPolicies = policies.map((policy, index) => {
    if (!isRecord(policy)) throw new PolicyEvaluationInputError(`Policy ${index + 1} must be an object.`);
    if (typeof policy.enabled !== 'boolean') throw new PolicyEvaluationInputError(`Policy ${index + 1} enabled must be a boolean.`);
    if (policy._id === undefined && policy.id === undefined) {
      throw new PolicyEvaluationInputError(`Policy ${index + 1} must have an id.`);
    }
    const policyId = policy._id ?? policy.id;
    if (typeof policyId !== 'string' && typeof policyId !== 'number') {
      throw new PolicyEvaluationInputError(`Policy ${index + 1} id must be a string or number.`);
    }
    if (!Array.isArray(policy.rules)) throw new PolicyEvaluationInputError(`Policy ${index + 1} rules must be an array.`);
    const rules = policy.rules.map((rule, ruleIndex) => {
      if (!isRecord(rule)) throw new PolicyEvaluationInputError(`Policy ${index + 1} rule ${ruleIndex + 1} must be an object.`);
      if (typeof rule.enabled !== 'boolean') throw new PolicyEvaluationInputError(`Policy ${index + 1} rule ${ruleIndex + 1} enabled must be a boolean.`);
      if (typeof rule.ruleId !== 'string' || !rule.ruleId.trim()) {
        throw new PolicyEvaluationInputError(`Policy ${index + 1} rule ${ruleIndex + 1} must have a ruleId.`);
      }
      const category = normalizeCategory(rule.category, `Policy ${index + 1} rule ${ruleIndex + 1}`);
      if (!Object.hasOwn(ACTION_RANK, rule.action)) {
        throw new PolicyEvaluationInputError(`Policy ${index + 1} rule ${ruleIndex + 1} action is unsupported.`);
      }
      return { ruleId: rule.ruleId, category, action: rule.action, enabled: rule.enabled };
    });
    return { policyId: String(policyId), enabled: policy.enabled, rules };
  });
  return { cleanFindings, cleanPolicies };
}

function compareReferences(left, right) {
  return left.policyId.localeCompare(right.policyId) || left.ruleId.localeCompare(right.ruleId);
}

/**
 * Evaluate detector findings against normalized policies. This is a pure function:
 * it does no database access, logging, HTTP work, mutation, or sensitive-text copying.
 * @param {Array<object>} findings Detector findings; `match` is intentionally ignored.
 * @param {Array<object>} policies Policies with id, enabled and rules fields.
 */
export function evaluatePolicies(findings, policies) {
  const { cleanFindings, cleanPolicies } = validateInputs(findings, policies);
  const activePolicies = cleanPolicies.filter((policy) => policy.enabled);
  const categories = [...new Set(cleanFindings.map((finding) => finding.category))].sort();
  const matches = [];
  const matchedCategories = new Set();

  for (const finding of cleanFindings) {
    for (const policy of activePolicies) {
      for (const rule of policy.rules) {
        if (rule.enabled && rule.category === finding.category) {
          matchedCategories.add(finding.category);
          matches.push({
            category: finding.category,
            finding: { ...finding },
            policyId: policy.policyId,
            ruleId: rule.ruleId,
            action: rule.action
          });
        }
      }
    }
  }

  const unmatchedCategories = categories.filter((category) => !matchedCategories.has(category));
  const orderedMatches = matches.sort((a, b) =>
    a.category.localeCompare(b.category) ||
    (a.finding.start ?? -1) - (b.finding.start ?? -1) ||
    (a.finding.end ?? -1) - (b.finding.end ?? -1) ||
    compareReferences(a, b) ||
    ACTION_RANK[b.action] - ACTION_RANK[a.action]
  );

  if (cleanFindings.length === 0) {
    return { decision: 'ALLOW', reasonCode: 'NO_FINDINGS', matchedFindings: [], matchedRules: [], unmatchedCategories: [], winningAction: null, winningRule: null, explanation: 'No sensitive findings were detected.' };
  }
  if (activePolicies.length === 0) {
    return {
      decision: 'BLOCK', reasonCode: 'POLICY_NOT_CONFIGURED',
      matchedFindings: cleanFindings, matchedRules: [], unmatchedCategories: categories,
      winningAction: 'BLOCK', winningRule: null,
      explanation: 'Sensitive findings were detected, but no enabled policy is configured.'
    };
  }
  if (orderedMatches.length === 0) {
    return {
      decision: 'ALLOW', reasonCode: 'NO_MATCHING_RULE',
      matchedFindings: cleanFindings, matchedRules: [], unmatchedCategories: categories,
      winningAction: null, winningRule: null,
      explanation: `No enabled rules match the detected categories: ${categories.join(', ')}.`
    };
  }

  const topRank = Math.max(...orderedMatches.map(({ action }) => ACTION_RANK[action]));
  const winningAction = Object.keys(ACTION_RANK).find((action) => ACTION_RANK[action] === topRank);
  // Deterministic tie: among rules with the winning action, choose the lexically first policy ID, then rule ID.
  const winningRule = orderedMatches
    .filter(({ action }) => action === winningAction)
    .sort(compareReferences)[0];
  const decision = winningAction;
  const reasonCode = ACTION_REASON[winningAction];
  const matchedFindings = cleanFindings.filter((finding) => matchedCategories.has(finding.category));
  return {
    decision,
    reasonCode,
    matchedFindings,
    matchedRules: orderedMatches.map(({ category, policyId, ruleId, action }) => ({ category, policyId, ruleId, action })),
    unmatchedCategories,
    winningAction,
    winningRule: { policyId: winningRule.policyId, ruleId: winningRule.ruleId, action: winningRule.action },
    explanation: `${winningAction} applies because it is the strongest enabled action among ${orderedMatches.length} matching rule${orderedMatches.length === 1 ? '' : 's'}.`
  };
}
