import { gatewayService } from '../../modules/gateway/gatewayService.js';
import { auditService } from '../../modules/audit/auditService.js';

export function createGatewayController(service = gatewayService, audit = auditService) {
  return {
    async chat(req, res) {
      const started = performance.now();
      let result;
      try {
        result = await service.chat(req.body.message);
      } catch (error) {
        try {
          await audit.record({ requestId: req.requestId, outcome: 'ERROR', errorCode: error.code ?? 'GATEWAY_FAILED', durationMs: performance.now() - started });
        } catch { /* Audit persistence is best-effort and must not alter enforcement. */ }
        throw error;
      }

      let auditStatus = 'RECORDED';
      try {
        const metadata = result.auditMetadata ?? {};
        await audit.record({
          requestId: req.requestId,
          outcome: metadata.outcome,
          policyDecision: metadata.policyDecision,
          reasonCode: metadata.reasonCode,
          provider: metadata.provider,
          matchedCategories: metadata.matchedCategories,
          policyReferences: metadata.policyReferences,
          policyVersions: metadata.policyVersions,
          replacementCounts: metadata.replacementCounts,
          durationMs: performance.now() - started,
          errorCode: metadata.errorCode
        });
      } catch {
        auditStatus = 'UNAVAILABLE';
      }
      const { auditMetadata, ...safeResult } = result;
      res.json({ ...safeResult, requestId: req.requestId, auditStatus });
    }
  };
}

export const gatewayController = createGatewayController();
