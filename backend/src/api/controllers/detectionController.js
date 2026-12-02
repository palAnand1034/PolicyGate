import { detectionEngine } from '../../modules/detection/detectionEngine.js';

/** Return findings to the development caller; this adapter neither logs nor stores them. */
export function createDetectionController(engine = detectionEngine) {
  return {
    scan(req, res) {
      const result = engine.scan(req.body.text);
      res.json({ count: result.findings.length, findings: result.findings });
    }
  };
}

export const detectionController = createDetectionController();
