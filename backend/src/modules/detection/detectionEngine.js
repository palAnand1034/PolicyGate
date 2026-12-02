import { detectEmails } from './detectors/emailDetector.js';
import { detectPhones } from './detectors/phoneDetector.js';
import { detectApiKeys } from './detectors/apiKeyDetector.js';
import { detectPasswords } from './detectors/passwordDetector.js';

export const DEFAULT_DETECTORS = Object.freeze([detectEmails, detectPhones, detectApiKeys, detectPasswords]);
const CATEGORY_PRIORITY = Object.freeze({ API_KEY: 4, PASSWORD: 3, EMAIL: 2, PHONE: 1 });
const MAX_TEXT_LENGTH = 100_000;

export class DetectionInputError extends Error {
  constructor(message = 'Input text must be a string no longer than 100000 characters.') {
    super(message);
    this.name = 'DetectionInputError';
    this.status = 400;
    this.code = 'INVALID_DETECTION_INPUT';
  }
}

export class DetectionEngineError extends Error {
  constructor() {
    super('Detection could not process the supplied text.');
    this.name = 'DetectionEngineError';
    this.status = 500;
    this.code = 'DETECTION_FAILED';
  }
}

function overlaps(left, right) {
  return left.start < right.end && right.start < left.end;
}

function validateFinding(finding, text) {
  return finding && Number.isInteger(finding.start) && Number.isInteger(finding.end) &&
    finding.start >= 0 && finding.end > finding.start && finding.end <= text.length &&
    finding.match === text.slice(finding.start, finding.end) &&
    ['EMAIL', 'PHONE', 'API_KEY', 'PASSWORD'].includes(finding.category) &&
    typeof finding.detector === 'string' && Number.isFinite(finding.confidence) &&
    finding.confidence >= 0 && finding.confidence <= 1;
}

function resolveOverlaps(findings) {
  // Stable conflict order: confidence, category priority, longer span, earlier start, detector ID.
  // Category priority for equal confidence is API_KEY > PASSWORD > EMAIL > PHONE.
  const ranked = [...findings].sort((a, b) =>
    b.confidence - a.confidence ||
    CATEGORY_PRIORITY[b.category] - CATEGORY_PRIORITY[a.category] ||
    (b.end - b.start) - (a.end - a.start) ||
    a.start - b.start ||
    a.detector.localeCompare(b.detector)
  );
  const selected = [];
  for (const finding of ranked) {
    if (!selected.some((existing) => overlaps(existing, finding))) selected.push(finding);
  }
  return selected.sort((a, b) => a.start - b.start || a.end - b.end || a.category.localeCompare(b.category));
}

/**
 * Create a source-agnostic detection engine. It can inspect prompts or future
 * provider responses; detector selection is injectable for focused test/config use.
 */
export function createDetectionEngine({ detectors = DEFAULT_DETECTORS } = {}) {
  return {
    scan(text) {
      if (typeof text !== 'string' || text.length > MAX_TEXT_LENGTH) throw new DetectionInputError();
      if (text.length === 0) return { findings: [] };

      try {
        const findings = detectors.flatMap((detector) => detector(text));
        if (!findings.every((finding) => validateFinding(finding, text))) throw new Error('invalid detector output');
        return { findings: resolveOverlaps(findings) };
      } catch (error) {
        if (error instanceof DetectionInputError) throw error;
        throw new DetectionEngineError();
      }
    }
  };
}

export const detectionEngine = createDetectionEngine();
