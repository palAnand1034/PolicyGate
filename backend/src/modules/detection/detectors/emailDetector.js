import { makeFinding } from '../finding.js';

const EMAIL_PATTERN = /(^|[^A-Z0-9.!#$%&'*+/=?^_`{|}~-])([A-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Z0-9!#$%&'*+/=?^_`{|}~-]+)*@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)*\.[A-Z]{2,63})(?![A-Z0-9_-])/gi;

function isValidEmailShape(address) {
  if (address.length > 254) return false;
  const [local, ...domainParts] = address.split('@');
  if (!local || local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  return domainParts[0].split('.').every((label) => label.length > 0 && label.length <= 63);
}

/** Detect syntactically valid, ASCII email address shapes without checking delivery. */
export function detectEmails(text) {
  const findings = [];
  EMAIL_PATTERN.lastIndex = 0;
  for (const match of text.matchAll(EMAIL_PATTERN)) {
    const prefix = match[1];
    const address = match[2];
    if (!isValidEmailShape(address)) continue;
    const start = match.index + prefix.length;
    findings.push(makeFinding(text, 'EMAIL', start, start + address.length, 'email', 1.0));
  }
  return findings;
}
