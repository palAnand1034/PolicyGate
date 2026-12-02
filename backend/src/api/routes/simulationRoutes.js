import { Router } from 'express';
import { createSimulationController } from '../controllers/simulationController.js';
import { validateSimulationRequest } from '../middleware/validateSimulationRequest.js';
import { simulationService } from '../../modules/simulation/simulationService.js';

export function createSimulationRoutes(service = simulationService) {
  const routes = Router();
  const controller = createSimulationController(service);
  routes.post('/run', validateSimulationRequest, controller.run);
  return routes;
}

export const simulationRoutes = createSimulationRoutes();
