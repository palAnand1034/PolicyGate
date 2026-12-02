import { describe, expect, it } from 'vitest';
import { detectApiKeys } from '../src/modules/detection/detectors/apiKeyDetector.js';

const syntheticSlackFixture = ["xoxb", "synthetic", "fixture", "000000000000000000000000"].join("-");

describe('API_KEY detector', () => {
  it.each([
    'sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZ123456',
    'ghp_1234567890abcdefghij',
    'github_pat_11AA22bb33CC44dd55EE66',
    `AIza${'A1'.repeat(17)}A`,
    'AKIA1234567890ABCDEF',
    'sk_live_abcdefghijklmnop',
    syntheticSlackFixture,
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
    'API_KEY=AbCdEfGh1234567890_xYz'
  ])('detects a supported synthetic provider-key shape', (text) => {
    expect(detectApiKeys(text).map((item) => item.match)).toContain(text.includes('=') ? text.split('=')[1] : text);
  });

  it.each([
    'api_key=short',
    'token=example',
    'The secret token is stored safely.',
    'ordinary_identifier_123456',
    'password=ordinary phrase'
  ])('does not flag an ordinary or low-confidence value', (text) => {
    expect(detectApiKeys(text)).toEqual([]);
  });
});
