import { Router } from 'express';
import { createAuditController } from '../controllers/auditController.js';
import { validateAuditQuery } from '../middleware/validateAuditQuery.js';
import { auditService } from '../../modules/audit/auditService.js';

export function createAuditRoutes(service = auditService) {
  const routes = Router();
  const controller = createAuditController(service);
  routes.get('/', validateAuditQuery, controller.list);
  routes.get('/:id', controller.detail);
  return routes;
}
