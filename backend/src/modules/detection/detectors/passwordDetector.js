import { makeFinding } from '../finding.js';

const PASSWORD_ASSIGNMENT = /(^|[^A-Za-z0-9_])(?:[A-Za-z0-9_]*?(?:password|passwd|pwd))["']?\s*[:=]\s*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^\s,;}\]]+))/gi;

/** Detect a value only when it is explicitly assigned to a password-like field. */
export function detectPasswords(text) {
  const findings = [];
  PASSWORD_ASSIGNMENT.lastIndex = 0;
  for (const match of text.matchAll(PASSWORD_ASSIGNMENT)) {
    const value = match[2] ?? match[3] ?? match[4];
    if (!value) continue;
    const capturedIndex = match[0].lastIndexOf(value);
    if (capturedIndex < 0) continue;
    const start = match.index + capturedIndex;
    findings.push(makeFinding(text, 'PASSWORD', start, start + value.length, 'password', 0.97));
  }
  return findings;
}
