import { testBenchService } from '../../modules/testBench/testBenchService.js';

export function createTestBenchController(service = testBenchService) {
  return {
    suite(req, res) {
      res.json({ suite: service.getSuite() });
    },
    async run(req, res) {
      res.json(await service.run(req.body));
    }
  };
}

export const testBenchController = createTestBenchController();
