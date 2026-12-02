import { policyService } from '../../modules/policies/policyService.js';

export function createPolicyController(service = policyService) {
  return {
    async list(req, res) {
      res.json({ policies: await service.list() });
    },
    async get(req, res) {
      res.json({ policy: await service.getById(req.params.id) });
    },
    async create(req, res) {
      res.status(201).json({ policy: await service.create(req.body) });
    },
    async update(req, res) {
      res.json({ policy: await service.update(req.params.id, req.body) });
    },
    async setStatus(req, res) {
      res.json({ policy: await service.setEnabled(req.params.id, req.body) });
    },
    async remove(req, res) {
      await service.remove(req.params.id);
      res.status(204).end();
    }
  };
}

export const policyController = createPolicyController();
