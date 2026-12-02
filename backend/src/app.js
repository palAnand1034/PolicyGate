import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { healthRoutes } from './api/routes/healthRoutes.js';
import { validateJson } from './api/middleware/validateJson.js';
import { errorHandler } from './api/middleware/errorHandler.js';
import { policyRoutes } from './api/routes/policyRoutes.js';
import { detectionRoutes } from './api/routes/detectionRoutes.js';
import { createGatewayRoutes } from './api/routes/gatewayRoutes.js';
import { gatewayService } from './modules/gateway/gatewayService.js';
import { createSimulationRoutes } from './api/routes/simulationRoutes.js';
import { simulationService } from './modules/simulation/simulationService.js';
import { createTestBenchRoutes } from './api/routes/testBenchRoutes.js';
import { testBenchService } from './modules/testBench/testBenchService.js';
import { requestId } from './api/middleware/requestId.js';
import { createAuditRoutes } from './api/routes/auditRoutes.js';
import { auditService } from './modules/audit/auditService.js';

/** Build the Express app separately from the listening server for testability. */
export function createApp({ clientOrigin = 'http://localhost:5173', nodeEnv = process.env.NODE_ENV ?? 'development', gateway = gatewayService, simulation = simulationService, testBench = testBenchService, audit = auditService } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: clientOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb', strict: true }));
  app.use(validateJson);
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }));
  app.use('/api/gateway', requestId);

  app.use('/api/health', healthRoutes);
  app.use('/api/policies', policyRoutes);
  app.use('/api/gateway', createGatewayRoutes(gateway, audit));
  app.use('/api/audit', createAuditRoutes(audit));
  app.use('/api/simulation', createSimulationRoutes(simulation));
  app.use('/api/test-bench', createTestBenchRoutes(testBench));
  if (nodeEnv !== 'production') app.use('/api/detection', detectionRoutes);
  app.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'The requested endpoint was not found.' } }));
  app.use(errorHandler);
  return app;
}
