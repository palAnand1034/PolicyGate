import { Router } from 'express';
import { detectionController } from '../controllers/detectionController.js';
import { validateDetectionScan } from '../middleware/validateDetectionScan.js';

export const detectionRoutes = Router();

detectionRoutes.post('/scan', validateDetectionScan, detectionController.scan);
