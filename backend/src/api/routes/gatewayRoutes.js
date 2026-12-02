import { Router } from 'express';
import { createGatewayController } from '../controllers/gatewayController.js';
import { validateGatewayChat } from '../middleware/validateGatewayChat.js';
import { gatewayService } from '../../modules/gateway/gatewayService.js';

export function createGatewayRoutes(service = gatewayService, audit) {
  const routes = Router();
  const controller = createGatewayController(service, audit);
  routes.post('/chat', validateGatewayChat, controller.chat);
  return routes;
}

export const gatewayRoutes = createGatewayRoutes();
