import { describe, expect, it } from 'vitest';
import { detectPhones } from '../src/modules/detection/detectors/phoneDetector.js';

describe('PHONE detector', () => {
  it.each([
    ['Mobile: 9876543210', '9876543210'],
    ['My phone is +91 98765 43210', '+91 98765 43210'],
    ['Reach me at 098765-43210', '098765-43210'],
    ['India trunk format: 09876543210', '09876543210'],
    ['Call +1 (415) 555-2671', '+1 (415) 555-2671'],
    ['UK: +44 20 7946 0958', '+44 20 7946 0958'],
    ['Australia: 0061 412 345 678', '0061 412 345 678']
  ])('detects supported phone format', (text, expected) => {
    expect(detectPhones(text).map((item) => item.match)).toContain(expected);
  });

  it.each([
    'Amount 1234567890',
    'Date 2026-12-01',
    'Account number 9988776655',
    'Invoice number 98765-43210',
    'Tracking id 98765 43210',
    'Long numeric identifier 1234567890123456',
    'The word mobile without a number'
  ])('does not classify ordinary numeric text as a phone', (text) => {
    expect(detectPhones(text)).toEqual([]);
  });
});
