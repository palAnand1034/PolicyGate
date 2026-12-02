import { describe, expect, it } from 'vitest';
import { detectEmails } from '../src/modules/detection/detectors/emailDetector.js';

describe('EMAIL detector', () => {
  it('detects common valid email shapes and preserves exact spans', () => {
    const text = 'Contact alice.smith+qa@example.co.uk, then ops_7@sub.example.org.';
    const findings = detectEmails(text);
    expect(findings.map((item) => item.match)).toEqual(['alice.smith+qa@example.co.uk', 'ops_7@sub.example.org']);
    for (const finding of findings) expect(text.slice(finding.start, finding.end)).toBe(finding.match);
  });

  it.each([
    'not-an-email',
    'user@localhost',
    'user@domain.c',
    'first..last@example.com',
    '.first@example.com',
    'last.@example.com',
    'user@example..com',
    'user @example.com',
    'user@example.com_suffix'
  ])('rejects malformed email shapes', (text) => {
    expect(detectEmails(text)).toEqual([]);
  });
});
