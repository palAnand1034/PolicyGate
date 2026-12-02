import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { getConfig } from './config/env.js';

const config = getConfig();

try {
  if (config.mongoUri) await connectDatabase(config.mongoUri, config.mongoDatabase);
  else console.warn('Starting API without MongoDB. Configure MONGODB_URI to enable database-backed features.');
} catch (error) {
  console.error(`MongoDB connection failed (${error.name ?? 'connection error'}). API will start in degraded mode.`);
}

const server = createApp({ clientOrigin: config.clientOrigin, nodeEnv: config.nodeEnv }).listen(config.port, () => {
  console.log(`PolicyGate API listening on port ${config.port}.`);
});

async function shutdown() {
  server.close(async () => {
    await disconnectDatabase();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
