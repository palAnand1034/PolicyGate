import { simulationService } from '../../modules/simulation/simulationService.js';

export function createSimulationController(service = simulationService) {
  return {
    async run(req, res) {
      res.json(await service.simulate(req.body));
    }
  };
}

export const simulationController = createSimulationController();
