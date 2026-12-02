import { Router } from 'express';
import { policyController } from '../controllers/policyController.js';

export const policyRoutes = Router();

policyRoutes.get('/', policyController.list);
policyRoutes.post('/', policyController.create);
policyRoutes.get('/:id', policyController.get);
policyRoutes.put('/:id', policyController.update);
policyRoutes.patch('/:id/status', policyController.setStatus);
policyRoutes.delete('/:id', policyController.remove);
