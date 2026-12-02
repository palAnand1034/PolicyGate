import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { getConfig } from '../src/config/env.js';
import { seedDefaultPolicy } from '../src/modules/policies/policyService.js';

const config = getConfig();
if (!config.mongoUri) throw new Error('MONGODB_URI must be set before seeding the example policy.');

try {
  await connectDatabase(config.mongoUri, config.mongoDatabase);
  const result = await seedDefaultPolicy();
  console.log(result.created ? 'Created the default example policy.' : 'Default example policy already exists; no changes made.');
} finally {
  await disconnectDatabase();
}
