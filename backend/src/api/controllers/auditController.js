import { auditService } from '../../modules/audit/auditService.js';

export function createAuditController(service = auditService) {
  return {
    async list(req, res) { res.json(await service.list(req.auditQuery)); },
    async detail(req, res) {
      const event = await service.getById(req.params.id);
      if (!event) return res.status(404).json({ error: { code: 'AUDIT_EVENT_NOT_FOUND', message: 'Audit event was not found.' } });
      res.json({ event });
    }
  };
}
