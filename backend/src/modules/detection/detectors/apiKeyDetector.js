import { makeFinding } from '../finding.js';

const RECOGNIZABLE_PATTERNS = [
  /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g
];

const SECRET_ASSIGNMENT = /(^|[^A-Za-z0-9_])(?:api[_-]?key|secret(?:[_-]?key)?|access[_-]?token|auth[_-]?token|client[_-]?secret|bearer[_-]?token|token)\s*[:=]\s*["']?([A-Za-z0-9_./+=-]{16,})/gi;

function hasHighEntropy(value) {
  const classes = [/[a-z]/.test(value), /[A-Z]/.test(value), /\d/.test(value), /[_./+=-]/.test(value)].filter(Boolean).length;
  return value.length >= 20 && new Set(value).size >= 10 && classes >= 3 && !/(.)\1{7,}/.test(value);
}

/** Detect recognizable synthetic/provider key shapes and high-confidence assignments. */
export function detectApiKeys(text) {
  const findings = [];
  for (const pattern of RECOGNIZABLE_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      findings.push(makeFinding(text, 'API_KEY', match.index, match.index + match[0].length, 'api-key', 0.99));
    }
  }

  SECRET_ASSIGNMENT.lastIndex = 0;
  for (const match of text.matchAll(SECRET_ASSIGNMENT)) {
    const value = match[2];
    if (!hasHighEntropy(value)) continue;
    const start = match.index + match[0].lastIndexOf(value);
    findings.push(makeFinding(text, 'API_KEY', start, start + value.length, 'api-key', 0.88));
  }
  return findings;
}
