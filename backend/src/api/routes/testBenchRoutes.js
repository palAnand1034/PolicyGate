import { Router } from 'express';
import { createTestBenchController } from '../controllers/testBenchController.js';
import { validateTestBenchRequest } from '../middleware/validateTestBenchRequest.js';
import { testBenchService } from '../../modules/testBench/testBenchService.js';

export function createTestBenchRoutes(service = testBenchService) {
  const routes = Router();
  const controller = createTestBenchController(service);
  routes.get('/suite', controller.suite);
  routes.post('/run', validateTestBenchRequest, controller.run);
  return routes;
}

export const testBenchRoutes = createTestBenchRoutes();
