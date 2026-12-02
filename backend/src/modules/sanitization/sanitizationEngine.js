const ACTION_RANK = Object.freeze({ ALLOW: 1, REDACT: 2, BLOCK: 3 });
const MAX_TEXT_LENGTH = 100_000;

export class SanitizationInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SanitizationInputError';
    this.code = 'INVALID_SANITIZATION_INPUT';
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function fail(message) {
  throw new SanitizationInputError(message);
}

function normalizeCategory(category, label) {
  if (typeof category !== 'string' || !/^[A-Za-z][A-Za-z0-9_:-]{0,63}$/.test(category.trim())) {
    fail(`${label} category must be a valid category identifier.`);
  }
  return category.trim().toUpperCase();
}

function validateText(text) {
  if (typeof text !== 'string' || text.length > MAX_TEXT_LENGTH) {
    fail('Text must be a string no longer than 100000 characters.');
  }
}

function validateFindings(text, findings) {
  if (!Array.isArray(findings)) fail('Findings must be an array.');
  return findings.map((finding, index) => {
    const label = `Finding ${index + 1}`;
    if (!isRecord(finding)) fail(`${label} must be an object.`);
    const category = normalizeCategory(finding.category, label);
    if (!Number.isInteger(finding.start) || !Number.isInteger(finding.end) ||
        finding.start < 0 || finding.end <= finding.start || finding.end > text.length) {
      fail(`${label} must have a non-empty span within the supplied text.`);
    }
    if (typeof finding.match !== 'string' || text.slice(finding.start, finding.end) !== finding.match) {
      fail(`${label} span does not match its supplied finding metadata.`);
    }
    if (finding.detector !== undefined && typeof finding.detector !== 'string') fail(`${label} detector must be a string.`);
    if (finding.confidence !== undefined && (!Number.isFinite(finding.confidence) || finding.confidence < 0 || finding.confidence > 1)) {
      fail(`${label} confidence must be between 0 and 1.`);
    }
    return { category, start: finding.start, end: finding.end, value: finding.match };
  });
}

function validateDecision(decision) {
  if (!isRecord(decision) || !['ALLOW', 'REDACT', 'BLOCK'].includes(decision.decision) ||
      typeof decision.reasonCode !== 'string' || !/^[A-Z][A-Z0-9_]{0,63}$/.test(decision.reasonCode) ||
      !Array.isArray(decision.matchedRules)) {
    fail('Policy decision must contain a supported decision, reasonCode, and matchedRules array.');
  }
  const matchedRules = decision.matchedRules.map((item, index) => {
    if (!isRecord(item)) fail(`Matched rule ${index + 1} must be an object.`);
    const category = normalizeCategory(item.category, `Matched rule ${index + 1}`);
    if (!Object.hasOwn(ACTION_RANK, item.action)) fail(`Matched rule ${index + 1} action is unsupported.`);
    if (typeof item.policyId !== 'string' || !item.policyId || typeof item.ruleId !== 'string' || !item.ruleId) {
      fail(`Matched rule ${index + 1} must include policyId and ruleId.`);
    }
    return { category, action: item.action };
  });
  const strongest = matchedRules.reduce((action, item) =>
    ACTION_RANK[item.action] > ACTION_RANK[action] ? item.action : action, 'ALLOW');
  if (decision.decision === 'ALLOW' && strongest !== 'ALLOW') fail('Policy decision conflicts with its matched rules.');
  if (decision.decision === 'REDACT' && strongest !== 'REDACT') fail('Policy decision conflicts with its matched rules.');
  // A BLOCK decision always wins even if the attached references also contain REDACT rules.
  return { decision: decision.decision, reasonCode: decision.reasonCode, matchedRules };
}

function result(status, reasonCode, sanitizedText, replacementsApplied, replacementCounts, placeholders, explanation) {
  return { status, reasonCode, sanitizedText, replacementsApplied, replacementCounts, placeholders, explanation };
}

/**
 * Apply a Policy Engine decision to the original text and Detection Engine findings.
 * Finding spans are verified against the original text; only safe metadata is returned.
 * @param {{text: string, findings: Array<object>, decision: object}} input
 */
export function sanitizeText(input) {
  if (!isRecord(input)) fail('Sanitization input must be an object.');
  const { text, findings, decision } = input;
  validateText(text);
  const checkedFindings = validateFindings(text, findings);
  const checkedDecision = validateDecision(decision);

  if (checkedDecision.decision === 'BLOCK') {
    return result('BLOCKED', checkedDecision.reasonCode, null, false, {}, [], 'The policy decision blocks this prompt; no sanitized text is available.');
  }
  if (checkedDecision.decision === 'ALLOW') {
    return result('ALLOWED', checkedDecision.reasonCode, text, false, {}, [], 'The policy decision allows this prompt without sanitization.');
  }

  const actionByCategory = new Map();
  for (const rule of checkedDecision.matchedRules) {
    const current = actionByCategory.get(rule.category) ?? 'ALLOW';
    if (ACTION_RANK[rule.action] > ACTION_RANK[current]) actionByCategory.set(rule.category, rule.action);
  }
  const orderedFindings = [...checkedFindings].sort((a, b) => a.start - b.start || a.end - b.end || a.category.localeCompare(b.category));
  for (let index = 0; index < orderedFindings.length; index += 1) {
    for (let next = index + 1; next < orderedFindings.length && orderedFindings[next].start < orderedFindings[index].end; next += 1) {
      const overlapIncludesRedaction = actionByCategory.get(orderedFindings[index].category) === 'REDACT' ||
        actionByCategory.get(orderedFindings[next].category) === 'REDACT';
      if (overlapIncludesRedaction) fail('Redaction findings overlap; sanitization cannot safely resolve the spans.');
    }
  }

  const redactions = orderedFindings.filter((finding) => actionByCategory.get(finding.category) === 'REDACT');

  const valuesByCategory = new Map();
  const replacements = redactions.map((finding) => {
    if (!valuesByCategory.has(finding.category)) valuesByCategory.set(finding.category, new Map());
    const values = valuesByCategory.get(finding.category);
    if (!values.has(finding.value)) values.set(finding.value, `[${finding.category}_${String(values.size + 1).padStart(3, '0')}]`);
    return { ...finding, placeholder: values.get(finding.value) };
  });

  let sanitizedText = text;
  for (const replacement of [...replacements].reverse()) {
    sanitizedText = `${sanitizedText.slice(0, replacement.start)}${replacement.placeholder}${sanitizedText.slice(replacement.end)}`;
  }

  const replacementCounts = {};
  for (const replacement of replacements) replacementCounts[replacement.category] = (replacementCounts[replacement.category] ?? 0) + 1;
  const placeholders = [...valuesByCategory.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .flatMap(([category, values]) => [...values.values()].map((placeholder) => ({
      category,
      placeholder,
      occurrences: replacements.filter((item) => item.category === category && item.placeholder === placeholder).length
    })));

  if (replacements.length === 0) {
    return result('SANITIZED', checkedDecision.reasonCode, text, false, {}, [], 'No findings have an effective REDACT action.');
  }
  return result('SANITIZED', checkedDecision.reasonCode, sanitizedText, true, replacementCounts, placeholders,
    `Redacted ${replacements.length} finding${replacements.length === 1 ? '' : 's'} using category placeholders.`);
}
