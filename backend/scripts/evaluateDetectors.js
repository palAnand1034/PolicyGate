import { detectionEngine } from '../src/modules/detection/detectionEngine.js';
import { DETECTION_EVALUATION_CASES } from '../tests/fixtures/detectionEvaluationCases.js';

console.log('Small synthetic dataset: regression metrics only, not production accuracy estimates.');
for (const [category, cases] of Object.entries(DETECTION_EVALUATION_CASES)) {
  let truePositives = 0;
  let falsePositives = 0;
  let falseNegatives = 0;

  for (const testCase of cases) {
    const expected = testCase.expected.filter((item) => item.category === category);
    const actual = detectionEngine.scan(testCase.text).findings.filter((item) => item.category === category);
    const matchedExpected = new Set();
    for (const finding of actual) {
      const index = expected.findIndex((item, itemIndex) => !matchedExpected.has(itemIndex) &&
        item.start === finding.start && item.end === finding.end);
      if (index === -1) falsePositives += 1;
      else { truePositives += 1; matchedExpected.add(index); }
    }
    falseNegatives += expected.length - matchedExpected.size;
  }

  const precision = truePositives + falsePositives === 0 ? 1 : truePositives / (truePositives + falsePositives);
  const recall = truePositives + falseNegatives === 0 ? 1 : truePositives / (truePositives + falseNegatives);
  console.log(`${category}: precision ${(precision * 100).toFixed(1)}% (${truePositives} TP, ${falsePositives} FP); recall ${(recall * 100).toFixed(1)}% (${truePositives} TP, ${falseNegatives} FN); ${cases.length} synthetic cases.`);
}
