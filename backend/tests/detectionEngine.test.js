import { describe, expect, it, vi } from 'vitest';
import { createDetectionEngine, DetectionInputError } from '../src/modules/detection/detectionEngine.js';
import { makeFinding } from '../src/modules/detection/finding.js';

const engine = createDetectionEngine();

describe('Detection Engine', () => {
  it('collects multiple categories in one prompt with exact JavaScript character offsets', () => {
    const text = 'Email: user@example.com; mobile: 9876543210; password="S3cret!"';
    const findings = engine.scan(text).findings;
    expect(findings.map(({ category, match }) => [category, match])).toEqual([
      ['EMAIL', 'user@example.com'],
      ['PHONE', '9876543210'],
      ['PASSWORD', 'S3cret!']
    ]);
    for (const finding of findings) {
      expect(text.slice(finding.start, finding.end)).toBe(finding.match);
    }
  });

  it('keeps offsets aligned with JavaScript string slicing after supplementary Unicode characters', () => {
    const text = '🙂 contact unicode@example.org';
    const finding = engine.scan(text).findings[0];
    expect(finding.start).toBe(text.indexOf('unicode@example.org'));
    expect(text.slice(finding.start, finding.end)).toBe('unicode@example.org');
  });

  it('returns an empty result for empty text and rejects invalid or oversized input safely', () => {
    expect(engine.scan('').findings).toEqual([]);
    expect(() => engine.scan(null)).toThrow(DetectionInputError);
    expect(() => engine.scan('x'.repeat(100_001))).toThrow(DetectionInputError);
    let safeError;
    try { engine.scan({ raw: 'synthetic-sensitive-value' }); } catch (error) { safeError = error; }
    expect(safeError).toBeInstanceOf(DetectionInputError);
    expect(safeError.message).not.toContain('synthetic-sensitive-value');
  });

  it('resolves overlap deterministically by confidence and documented category priority', () => {
    const lowRanked = (text) => [makeFinding(text, 'EMAIL', 0, 7, 'email-test', 0.9)];
    const highRanked = (text) => [makeFinding(text, 'PASSWORD', 0, 7, 'password-test', 0.9)];
    const another = (text) => [makeFinding(text, 'EMAIL', 9, 13, 'email-test', 1)];
    const overlapEngine = createDetectionEngine({ detectors: [lowRanked, another, highRanked] });
    const findings = overlapEngine.scan('abcdefgh ijkl').findings;
    expect(overlapEngine.scan('abcdefgh ijkl').findings).toEqual(findings);
    expect(findings.map(({ category, match }) => [category, match])).toEqual([
      ['PASSWORD', 'abcdefg'], ['EMAIL', 'ijkl']
    ]);
  });

  it('resolves a real PASSWORD/API_KEY overlap consistently in favor of the higher-confidence API_KEY finding', () => {
    const text = 'password=sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZ123456';
    const first = engine.scan(text).findings;
    const second = engine.scan(text).findings;

    expect(first).toEqual(second);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ category: 'API_KEY', detector: 'api-key', confidence: 0.99 });
    expect(text.slice(first[0].start, first[0].end)).toBe(first[0].match);
  });

  it('does not log prompts or findings while scanning', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      engine.scan('password="SyntheticOnly-42"');
      expect(log).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
      warn.mockRestore();
      error.mockRestore();
    }
  });

  it('rejects malformed detector output without exposing prompt content', () => {
    const brokenDetector = () => { throw new Error('private prompt text'); };
    expect(() => createDetectionEngine({ detectors: [brokenDetector] }).scan('private prompt text'))
      .toThrow('Detection could not process the supplied text.');
  });
});
