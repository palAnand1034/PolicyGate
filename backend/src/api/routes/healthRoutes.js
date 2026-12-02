import { Router } from 'express';
import { getDatabaseStatus } from '../../config/database.js';

export const healthRoutes = Router();

healthRoutes.get('/', (req, res) => {
  const database = getDatabaseStatus();
  res.json({
    status: database === 'connected' ? 'ok' : 'degraded',
    service: 'PolicyGate API',
    database,
    timestamp: new Date().toISOString()
  });
});
