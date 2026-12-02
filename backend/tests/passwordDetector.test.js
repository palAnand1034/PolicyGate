import { describe, expect, it } from 'vitest';
import { detectPasswords } from '../src/modules/detection/detectors/passwordDetector.js';

describe('PASSWORD detector', () => {
  it.each([
    ['password = "example"', 'example'],
    ['password: hunter2', 'hunter2'],
    ['DB_PASSWORD=TestOnly-42', 'TestOnly-42'],
    ['{"password": "jsonExample"}', 'jsonExample'],
    ["{\"pwd\":'oneTimeSample'}", 'oneTimeSample'],
    ['PASSWORD = password', 'password']
  ])('extracts only explicitly assigned password values', (text, expected) => {
    expect(detectPasswords(text).map((item) => item.match)).toContain(expected);
  });

  it.each([
    'Please reset your password before continuing.',
    'A password manager can help.',
    'The word password appears in this sentence.',
    'password =',
    'DB_PASSWORD=""'
  ])('ignores ordinary mentions without an assignment value', (text) => {
    expect(detectPasswords(text)).toEqual([]);
  });
});
