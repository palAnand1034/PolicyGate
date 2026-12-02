/** Build a finding whose offsets always refer to the original JavaScript string. */
export function makeFinding(text, category, start, end, detector, confidence) {
  return { category, start, end, match: text.slice(start, end), detector, confidence };
}
